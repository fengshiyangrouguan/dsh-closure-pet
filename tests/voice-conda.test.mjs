import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { realAdapter, realRunner, engineRoot } from '../lib/voice/real.js'
import { createGenerator } from '../lib/voice/generator.js'

test('Conda runner cannot change prefix or remove a manually deployed engine', async () => {
  const signal = new AbortController().signal
  await assert.rejects(realRunner('source', { root: 'another-dir', signal }), /FIXED_PREFIX_REQUIRED/)
  await assert.rejects(realRunner('uninstalling', { root: engineRoot, signal }), /EXTERNAL_ENGINE/)
  const adapter = realAdapter()
  await assert.rejects(adapter({ reference: { ms: 30001 }, signal }), /REFERENCE_TOO_LONG/)
  await assert.rejects(adapter({ signal: AbortSignal.abort() }), { name: 'AbortError' })
})

test('process adapter retains queue slot until cancellation cleanup completes', async () => {
  let release, calls = 0
  const barrier = new Promise(resolve => { release = resolve })
  const adapter = Object.assign(async () => { calls++; await barrier }, { waitForExit: true })
  const jobs = createGenerator({ adapter, storage: { get() {} }, references: {
    get() { return { lang: 'zh' } }, audio() { return Buffer.alloc(0) },
  } })
  const input = { lang: 'zh', textZh: '短句' }
  const first = jobs.enqueue(input)
  const next = jobs.enqueue(input)
  await Promise.resolve()
  jobs.cancel(first.id)
  await delay(150)
  assert.equal(calls, 1)
  assert.equal(jobs.status(next.id).state, 'queued')
  release()
  await delay(10)
  assert.equal(calls, 2)
  assert.equal(jobs.status(first.id).state, 'cancelled')
})
