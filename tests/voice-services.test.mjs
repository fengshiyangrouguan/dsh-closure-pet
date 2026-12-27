import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createInstaller } from '../lib/voice/installer.js'
import { mockAdapter, probe, validateRoot, issueDirectory } from '../lib/voice/engine.js'
import { createVoiceStorage } from '../lib/voice/storage.js'
import { createReferences } from '../lib/voice/references.js'
import { createGenerator } from '../lib/voice/generator.js'
import { voiceBase, voiceHandler } from '../lib/voice/http.js'

const inspect = async () => ({ platform: 'win32', arch: 'x64' })
const wav = await mockAdapter({ signal: new AbortController().signal, progress() {} })
function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'voice 测试 '))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const root = path.join(home, 'closure-voice-engine')
  const storage = createVoiceStorage(home)
  const references = createReferences(storage.root)
  return { home, root, storage, references }
}
async function until(fn) {
  for (let i = 0; i < 250; i++) { if (await fn()) return; await delay(10) }
  assert.fail('timed out')
}

test('preflight reports disk, CPU, available memory and path warnings', async t => {
  const { root } = setup(t)
  const report = await probe(root)
  assert.ok(report.cores && report.freeBytes && report.availableMemory)
  assert.ok(report.warnings.includes('NON_ASCII_PATH') && report.warnings.includes('SPACES_IN_PATH'))
})

test('engine and data must be disjoint, including junction aliases', t => {
  const { home, storage } = setup(t)
  fs.mkdirSync(storage.root)
  const alias = path.join(home, 'alias')
  fs.symlinkSync(storage.root, alias, 'junction')
  for (const dir of [home, storage.root, path.join(storage.root, 'nested'), path.join(alias, 'nested')]) {
    assert.throws(() => validateRoot(home, dir), /DATA_OVERLAP/)
  }
})

test('installer persists failed checkpoint, cleans partial, retries and uninstalls without touching clips', async t => {
  const { home, root, storage } = setup(t)
  storage.put('你好', 'zh', wav, 500)
  const seen = []
  let fail = true
  const runner = async (stage, { partial }) => {
    seen.push(stage)
    if (fail && stage === 'dependencies') { fs.writeFileSync(partial, 'test'); throw Error('offline') }
  }
  let engine = createInstaller(home, { runner, inspect })
  engine.install(root)
  await engine.wait()
  assert.equal(engine.status().state, 'failed')
  assert.deepEqual(engine.status().completed, ['preflight','source','environment'])
  assert.ok(!fs.existsSync(path.join(root, '.dependencies.part')))
  engine = createInstaller(home, { runner, inspect })
  fail = false
  engine.retry()
  await engine.wait()
  assert.equal(engine.status().state, 'ready')
  assert.deepEqual(seen.slice(4), ['preflight','dependencies','model','verify'])
  await engine.uninstall()
  assert.equal(engine.status().state, 'absent')
  assert.ok(!fs.existsSync(root))
  assert.deepEqual(await storage.audio(storage.get('你好').zh), wav)
})

test('pause, restart, resume; reject unmanaged files and swapped ownership', async t => {
  const { home, root } = setup(t)
  let engine = createInstaller(home, { inspect })
  engine.install(root)
  engine.cancel()
  await engine.wait()
  assert.equal(engine.status().state, 'paused')
  engine = createInstaller(home, { inspect })
  engine.retry()
  await engine.wait()
  fs.writeFileSync(path.join(root, 'keep'), 'user file')
  await assert.rejects(engine.uninstall(), /UNMANAGED_FILES/)
  assert.ok(fs.existsSync(path.join(root, 'keep')))
  fs.writeFileSync(path.join(root, '.voice-owner'), 'wrong')
  await assert.rejects(engine.uninstall(), /NOT_OWNED/)
})

test('uninstall refuses redirected root pointing at voice data', async t => {
  const { home, root, storage } = setup(t)
  const engine = createInstaller(home, { inspect })
  engine.install(root)
  await engine.wait()
  fs.renameSync(root, storage.root)
  fs.symlinkSync(storage.root, root, 'junction')
  await assert.rejects(engine.uninstall(), /DATA_OVERLAP/)
  assert.ok(fs.existsSync(path.join(storage.root, '.voice-owner')))
})

test('reference CRUD, invalid WAV, oversize, empty transcript and manual fallback', t => {
  const { references } = setup(t)
  const good = { lang: 'ja', transcript: 'こんにちは', wav }
  for (const bad of [{ lang: 'x' }, { transcript: '  ' }, { wav: wav.subarray(1) }, { wav: Buffer.alloc(8388609) }]) {
    assert.throws(() => references.add({ ...good, ...bad }))
  }
  assert.throws(() => references.importPrts(), /PRTS_MANUAL_IMPORT_REQUIRED/)
  const item = references.add(good)
  assert.deepEqual(references.list(), [item])
  assert.deepEqual(references.audio(item.id), wav)
  references.remove(item.id)
  assert.deepEqual(references.list(), [])
})

function queue(t, options) {
  const { storage, references } = setup(t)
  const { id } = references.add({ lang: 'zh', transcript: '你好', wav })
  const jobs = createGenerator({ storage, references, ...options })
  return { jobs, storage, input: { textZh: '测试', lang: 'zh', referenceId: id } }
}
test('serial adapter, queued and running cancellation, progress and next job', async t => {
  let active = 0, peak = 0
  const { jobs, input } = queue(t, { adapter: async ({ signal, progress }) => {
    peak = Math.max(peak, ++active)
    progress(36)
    try { await delay(30, null, { signal }); return wav } finally { active-- }
  } })
  const ids = [1,2,3,4].map(() => jobs.enqueue(input).id)
  await Promise.resolve()
  assert.equal(jobs.status(ids[0]).progress, 36)
  jobs.cancel(ids[1])
  jobs.cancel(ids[0])
  await until(() => jobs.status(ids[3]).state === 'candidate')
  assert.deepEqual(ids.map(id => jobs.status(id).state), ['cancelled','cancelled','candidate','candidate'])
  assert.equal(peak, 1)
})

test('hung adapter times out without stalling next job', async t => {
  let first = true
  const { jobs, input } = queue(t, { timeoutMs: 20, adapter: () => {
    if (first) { first = false; return new Promise(() => {}) }
    return wav
  } })
  const a = jobs.enqueue(input), b = jobs.enqueue(input)
  await until(() => jobs.status(b.id).state === 'candidate')
  assert.equal(jobs.status(a.id).state, 'timeout')
  assert.throws(() => jobs.confirm(a.id), /NOT_CANDIDATE/)
})

test('candidate requires confirmation, rejects stale save, preserves other language and backup', async t => {
  const { jobs, input, storage } = queue(t)
  assert.throws(() => jobs.enqueue({ ...input, lang: 'ja' }), /TRANSLATION_REQUIRED/)
  const original = Buffer.from(wav); original[45] = 1
  for (const lang of ['zh','ja']) storage.put(input.textZh, lang, original, 500)
  const before = storage.get(input.textZh)
  const a = jobs.enqueue(input), b = jobs.enqueue(input)
  await until(() => jobs.status(b.id).state === 'candidate')
  assert.deepEqual(storage.get(input.textZh), before)
  jobs.confirm(a.id)
  assert.throws(() => jobs.confirm(b.id), /CLIP_CHANGED/)
  assert.equal(storage.get(input.textZh).ja, before.ja)
  storage.rollback(input.textZh, 'zh')
  assert.deepEqual(await storage.audio(storage.get(input.textZh).zh), original)
})
async function httpSetup(t, allowDesktopForward = false) {
  const { home } = setup(t)
  const server = http.createServer(voiceHandler(home, { inspect, allowDesktopForward }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  function call(route, method = 'GET', data, headers) {
    const form = data instanceof FormData
    return fetch(origin + voiceBase + route, { method, headers: { origin, ...(!form && { 'content-type': 'application/json' }), ...headers },
      body: form ? data : JSON.stringify(data) })
  }
  return { home, call, origin }
}
function upload(fields) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  form.set('audio', new Blob([wav], { type: 'audio/wav' }), 'sample.wav')
  return form
}

test('HTTP installer ticket, retry/cancel, references, candidate preview, confirm, rollback and delete', async t => {
  const { home, call } = await httpSetup(t)
  const ticket = issueDirectory(home, home)
  const install = { ticket, mock: true, consent: true }
  assert.equal((await call('engine/install', 'POST', install)).status, 202)
  assert.equal((await call('engine/cancel', 'POST')).status, 202)
  const state = async () => (await (await call('engine')).json()).state
  await until(async () => await state() === 'paused')
  assert.equal((await call('engine/retry', 'POST')).status, 202)
  await until(async () => await state() === 'ready')
  assert.equal((await call('engine/install', 'POST', install)).status, 403)
  const ref = await (await call('references', 'POST', upload({ consent: 'true', lang: 'ja', transcript: 'こんにちは' }))).json()
  assert.ok(ref.id)
  assert.deepEqual(await (await call('references')).json(), [ref])
  assert.deepEqual(Buffer.from(await (await call(`references/${ref.id}/audio`)).arrayBuffer()), wav)
  const key = { textZh: '你好', lang: 'ja' }
  const submit = async () => (await (await call('jobs', 'POST', { ...key, mock: true, textJa: 'こんにちは', referenceId: ref.id })).json()).id
  const jobId = await submit()
  assert.equal((await (await call('jobs/' + jobId)).json()).state, 'candidate')
  const preview = (range) => call('jobs/' + jobId + '/audio', 'GET', undefined, range ? { range } : {})
  const full = await preview()
  assert.equal(full.status, 200)
  assert.equal(full.headers.get('accept-ranges'), 'bytes')
  assert.equal(full.headers.get('content-length'), String(wav.length))
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), wav)
  for (const [range, start, end] of [['bytes=0-43', 0, 43], ['bytes=44-', 44, wav.length - 1],
    ['bytes=-4', wav.length - 4, wav.length - 1]]) {
    const part = await preview(range)
    assert.equal(part.status, 206)
    assert.equal(part.headers.get('content-range'), 'bytes ' + start + '-' + end + '/' + wav.length)
    assert.equal(part.headers.get('content-length'), String(end - start + 1))
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), wav.subarray(start, end + 1))
  }
  const beyond = await preview('bytes=' + wav.length + '-')
  assert.equal(beyond.status, 416)
  assert.equal(beyond.headers.get('content-range'), 'bytes */' + wav.length)
  assert.deepEqual(await (await call('manifest.json')).json(), {})
  assert.equal((await call('clips', 'PUT', { jobId })).status, 200)
  const current = async () => (await (await call('manifest.json')).json()).你好.ja
  assert.equal((await call('clips', 'PUT', upload({ ...key, previous: await current() }))).status, 200)
  assert.equal((await call('clips/rollback', 'POST', { ...key, previous: await current() })).status, 200)
  assert.equal((await call('clips', 'DELETE', { ...key, previous: await current() })).status, 200)
  assert.equal((await call('jobs/' + await submit(), 'DELETE')).status, 200)
  assert.equal((await call('references', 'DELETE', { id: ref.id })).status, 200)
  assert.equal((await call('engine', 'DELETE')).status, 200)
})

test('HTTP rejects cross-site, foreign or missing Origin, Host, traversal, paths, oversized bodies and PRTS', async t => {
  const { call, origin } = await httpSetup(t)
  for (const headers of [{ origin: 'null' }, { origin: 'http://other' }, { 'sec-fetch-site': 'cross-site' }]) {
    assert.equal((await call('references', 'DELETE', {}, headers)).status, 403)
  }
  for (const headers of [{}, { host: 'other', origin: 'http://other' }]) {
    const code = await new Promise((resolve, reject) => {
      http.request(origin + voiceBase + 'jobs', { method: 'POST', headers }, res => {
        res.resume(); resolve(res.statusCode)
      }).on('error', reject).end()
    })
    assert.equal(code, 403)
  }
  assert.equal((await call('references/%2e%2e%2fsecret/audio')).status, 400)
  assert.equal((await call('engine/install', 'POST', { path: 'D:\\' })).status, 400)
  assert.equal((await call('jobs', 'POST', { x: 'x'.repeat(18000) })).status, 413)
  assert.equal((await (await call('references', 'POST', { source: 'prts' })).json()).error, 'PRTS_MANUAL_IMPORT_REQUIRED')
})

test('DSH Desktop forwarded writes: host cookie, no Origin or Fetch-Site, explicit workbench header', async t => {
  const { origin } = await httpSetup(t, true)
  const headers = { cookie: 'desktop=test', 'x-dsh-voice': '1' }
  const send = (route, method, body, extra = headers) => fetch(origin + voiceBase + route, { method, body, headers: extra })
  const ref = await send('references', 'POST', upload({ consent: 'true', lang: 'zh', transcript: '任命助理' }))
  assert.equal(ref.status, 201)
  const { id } = await ref.json()
  assert.equal((await send('clips', 'PUT', upload({ textZh: '你好', lang: 'zh' }))).status, 200)
  const json = JSON.stringify({ id })
  for (const invalid of [
    { cookie: headers.cookie }, { 'x-dsh-voice': '1' }, { ...headers, origin: 'null' },
    { ...headers, origin: 'https://other.example' }, { ...headers, origin: origin.replace('127.0.0.1', 'localhost') },
    { ...headers, origin: 'http://127.0.0.1:1' }, { ...headers, 'sec-fetch-site': 'cross-site' },
    { ...headers, 'sec-fetch-site': 'same-site' },
  ]) {
    assert.equal((await send('references', 'DELETE', json, invalid)).status, 403)
  }
  assert.equal((await send('references', 'DELETE', json, { ...headers, 'content-type': 'application/json' })).status, 200)
})

test('generation uses audio only unless the user confirms a matching transcript', async t => {
  const modes = []
  const { jobs, input } = queue(t, { adapter: async job => {
    modes.push(job.useTranscript)
    return wav
  } })
  assert.throws(() => jobs.enqueue({ ...input, useTranscript: 'false' }), /INVALID_MODE/)
  jobs.enqueue(input)
  const last = jobs.enqueue({ ...input, useTranscript: true })
  await until(() => jobs.status(last.id).state === 'candidate')
  assert.deepEqual(modes, [false, true])
})
