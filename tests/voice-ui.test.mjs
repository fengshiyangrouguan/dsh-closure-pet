import { guardVoiceDrag } from '../assets/src/ui/voice/drag.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { mono, pcm16, trimSilence, moveEdge, peaks } from '../assets/src/ui/voice/waveform.js'
import { warningText, installing } from '../assets/src/ui/voice/installer.js'
import { upload } from '../assets/src/ui/voice/api.js'
import { createVoiceStorage } from '../lib/voice/storage.js'
import { duration } from '../lib/voice/validation.js'

test('mix down stereo and compute absolute waveform peaks', () => {
  const stereo = [
    [1, -1, 0.5, 1],
    [-1, -0.5, 0.5, 1],
  ]
  const samples = mono({ length: 4, numberOfChannels: 2, getChannelData: (c) => stereo[c] })
  assert.deepEqual([...samples], [0, -0.75, 0.5, 1])
  assert.deepEqual([...peaks(samples, 2)], [0.75, 1])
})

test('PCM16 encodes a half-open region; clips sample levels, preserves rate', () => {
  const data = new Float32Array(48000)
  data[24000] = -2
  data[24001] = 2
  const bytes = Buffer.from(pcm16(data, 24000, 24000, 36000))
  assert.equal(duration(bytes), 500)
  assert.equal(bytes.readInt16LE(44), -32768)
  assert.equal(bytes.readInt16LE(46), 32767)
  assert.equal(bytes.length, 24044)
  for (const range of [
    [0, 1],
    [-1, 5000],
    [0, 48001],
    [500, 499],
  ])
    assert.throws(() => pcm16(data, 24000, ...range))
})

test('trimming leaves 60ms padding on both edges and preserves inner pauses', () => {
  const samples = new Float32Array(16000)
  assert.equal(trimSilence(samples, 16000), null)
  samples.fill(0.001)
  assert.equal(trimSilence(samples, 16000), null)
  samples.fill(0.2, 3200, 4800)
  samples.fill(-0.5, 9600, 12800)
  assert.deepEqual(trimSilence(samples, 16000), [2240, 13760])
  samples.fill(-1)
  assert.deepEqual(trimSilence(samples, 16000), [0, 16000])
})

test('selection handles stay inside clip and cannot cross or shrink below minimum', () => {
  assert.deepEqual(moveEdge([10, 80], 0, 100, 100, 5), [75, 80])
  assert.deepEqual(moveEdge([10, 80], 1, -20, 100, 5), [10, 15])
  assert.deepEqual(moveEdge([10, 80], 1, 120, 100, 5), [10, 100])
  assert.deepEqual(moveEdge([10, 80], 0, -20, 100, 5), [0, 80])
})

test('editor multipart includes conflict token and a backend-compatible WAV', async () => {
  const form = upload(
    { textZh: '测试', lang: 'ja', previous: 'old.wav' },
    new Float32Array(16000),
    16000,
    1000,
    9000,
  )
  assert.equal(form.get('previous'), 'old.wav')
  assert.equal(form.get('audio').type, 'audio/wav')
  assert.equal(duration(Buffer.from(await form.get('audio').arrayBuffer())), 500)
})

test('preflight warning labels and polling lifecycle', () => {
  const hints = warningText({
    warnings: ['NON_ASCII_PATH', 'SPACES_IN_PATH', 'LOW_MEMORY'],
    gpu: ['RTX, 6141 MiB, 621'],
  })
  for (const word of ['中文', '空格', '内存', '6 GiB']) assert.ok(hints.join('').includes(word))
  assert.ok(installing('model') && installing('verify'))
  assert.ok(!installing('ready') && !installing('failed') && !installing('paused'))
})

test('confirmed Japanese translation survives edits; rollback and removal match the audio', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-ja-'))
  t.after(() => fs.rmSync(home, { force: true, recursive: true }))
  const db = createVoiceStorage(home)
  const bytes = Buffer.from(pcm16(new Float32Array(8000), 16000))
  db.put('你好', 'zh', bytes, 500)
  db.put('你好', 'ja', bytes, 500, 'こんにちは')
  db.put('你好', 'ja', bytes, 500, 'やあ')
  db.put('你好', 'ja', bytes, 500)
  assert.equal(db.get('你好').textJa, 'やあ')
  db.rollback('你好', 'ja')
  assert.equal(db.get('你好').textJa, 'こんにちは')
  db.remove('你好', 'ja')
  assert.equal(db.get('你好').textJa, undefined)
  assert.ok(db.get('你好').zh)
})

test('modal captures drag events, routes only zone drops and releases chat on cleanup', () => {
  const win = new EventTarget()
  const dialog = { open: true, ownerDocument: { defaultView: win } }
  const node = { contains: target => target === node }
  let highlighted = false, hostCalls = 0
  const received = []
  const zone = { current: { node, highlight: value => { highlighted = value }, pick: files => received.push(...files) } }
  const release = guardVoiceDrag(dialog, zone)
  const file = new File(['sample'], '任命助理.wav', { type: 'audio/wav' })
  function drag(type, inside = false) {
    const e = new Event(type, { cancelable: true, bubbles: true })
    e.composedPath = () => inside ? [{}, node, dialog, win] : [dialog, win]
    e.dataTransfer = { types: ['Files'], files: [file] }
    win.dispatchEvent(e)
    return e.defaultPrevented
  }
  const types = ['dragenter', 'dragover', 'dragleave', 'drop']
  for (const type of types) {
    win.addEventListener(type, () => hostCalls++)
    assert.equal(drag(type), true)
  }
  assert.deepEqual(received, [])
  drag('dragenter', true)
  assert.equal(highlighted, true)
  drag('dragleave', true)
  assert.equal(highlighted, false)
  drag('dragover', true)
  assert.equal(highlighted, true)
  drag('drop', true)
  assert.equal(highlighted, false)
  assert.deepEqual(received, [file])
  zone.current = null
  drag('drop')
  assert.equal(hostCalls, 0)
  release()
  for (const type of types) assert.equal(drag(type), false)
  assert.equal(hostCalls, 4)
})
