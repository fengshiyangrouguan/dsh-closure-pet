import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createVoiceStorage } from '../lib/voice/storage.js'
import { createVoice } from '../assets/src/voice.js'

function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-voice-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  return { home, db: createVoiceStorage(home) }
}
const a = Buffer.from('mock original'), b = Buffer.from('mock edited')
const base = { 你好: { zh: 'old.ogg', zhMs: 900, ja: 'ja.ogg', jaMs: 700 } }

test('updates persist, per-language merge, rollback restores first bytes and duration', async t => {
  const { home, db } = setup(t)
  db.put('你好', 'zh', a, 100)
  db.put('你好', 'zh', b, 50)
  const reopened = createVoiceStorage(home)
  const row = reopened.list(base).你好
  assert.equal(row.ja, 'ja.ogg')
  assert.equal(row.zhMs, 50)
  assert.deepEqual(await reopened.audio(row.zh), b)
  assert.ok(reopened.rollback('你好', 'zh'))
  assert.deepEqual(await db.audio(db.get('你好').zh), a)
  assert.equal(db.get('你好').zhMs, 100)
  assert.equal(base.你好.zhMs, 900)
})

test('delete one language without touching the other; clean backups', t => {
  const { db } = setup(t)
  for (const lang of ['zh','ja']) db.put('__proto__', lang, a, 100)
  db.remove('__proto__', 'zh')
  assert.equal(db.get('__proto__').jaMs, 100)
  assert.equal(db.remove('__proto__', 'zh'), false)
  db.remove('__proto__', 'ja')
  assert.equal(db.get('__proto__'), undefined)
  for (const dir of ['generated','originals']) assert.deepEqual(fs.readdirSync(path.join(db.root, dir)), [])
})

test('invalid updates do not replace clips; missing generated file falls back', t => {
  const { db } = setup(t)
  db.put('你好', 'zh', a, 100)
  const name = db.get('你好').zh
  assert.throws(() => db.put('你好', 'zh', b, -1))
  assert.throws(() => db.audio('../manifest.json'))
  fs.unlinkSync(path.join(db.root, 'generated', name))
  assert.deepEqual(db.list(base).你好, base.你好)
  assert.ok(db.rollback('你好', 'zh'))
})

test('desktop loopback + Mock Audio: refresh, fallback, delete, bubble only', async t => {
  const { home, db } = setup(t)
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  })
  const { startServer } = await import('../runtime/electron-helper/server.cjs')
  const server = await new Promise((resolve, reject) => startServer({ onReady: (err, port, s) => err ? reject(err) : resolve(s) }))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const fetchReal = globalThis.fetch
  const played = []
  let broken = false
  const oldAudio = globalThis.Audio
  t.after(() => { globalThis.Audio = oldAudio; globalThis.fetch = fetchReal })
  globalThis.fetch = (url, opts) => url.includes('/assets/') ? Promise.resolve(Response.json(base)) : fetchReal(origin + url, opts)
  globalThis.Audio = class {
    constructor(url) { this.url = url }
    addEventListener() {}
    pause() {}
    async play() {
      played.push(this.url)
      if (this.url.endsWith('.ogg')) { this.duration = 0.9; return }
      const res = await fetch(this.url)
      assert.equal(res.headers.get('content-type'), 'audio/wav')
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), a)
      if (broken) throw Error('decode')
      this.duration = 0.1
    }
  }
  const voice = createVoice(() => ({ voice: true, voiceVolume: 1 }))
  assert.equal(await voice.play('你好'), 900)
  db.put('你好', 'zh', a, 100)
  assert.equal(await voice.play('你好'), 100)
  assert.equal(voice.duration('你好'), 100)
  assert.match(played.at(-1), /^\/dsh-closure\/voice\/audio\//)
  broken = true
  assert.equal(await voice.play('你好'), 900)
  db.remove('你好', 'zh')
  await voice.refresh()
  assert.equal(voice.duration('你好'), 900)
  assert.equal(await voice.play('未知'), 0)
  assert.equal((await fetch('/dsh-closure/voice/manifest.json', { method: 'POST' })).status, 405)
  assert.equal((await fetch('/dsh-closure/voice/audio/manifest.json')).status, 404)
})

test('stop cancels pending lookup before playback', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(base))
  const voice = createVoice(() => ({ voice: true, voiceVolume: 1 }))
  const result = voice.play('你好')
  voice.stop()
  assert.equal(await result, 0)
})
