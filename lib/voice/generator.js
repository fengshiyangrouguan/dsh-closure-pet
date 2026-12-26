import { randomUUID } from 'node:crypto'
import { check, duration, language, text } from './validation.js'
import { mockAdapter } from './engine.js'

export function createGenerator({ storage, references, adapter = mockAdapter, timeoutMs = 60000 }) {
  const jobs = new Map()
  let busy = false
  function find(id) {
    check(jobs.has(id), 'JOB_NOT_FOUND', 404)
    return jobs.get(id)
  }
  function status(id) {
    const { wav, controller, ...publicJob } = find(id)
    return { ...publicJob, mock: adapter === mockAdapter }
  }
  function cancel(id) {
    const job = find(id)
    check(['queued', 'running', 'candidate'].includes(job.state), 'INVALID_STATE', 409)
    job.state = 'cancelled'
    delete job.wav
    job.controller.abort()
    return status(id)
  }
  async function pump() {
    if (busy) return
    busy = true
    for (const job of jobs.values()) {
      if (job.state !== 'queued') continue
      job.state = 'running'
      const { signal } = job.controller
      let grace
      const timer = setTimeout(() => {
        if (!signal.aborted) { job.state = 'timeout'; job.controller.abort() }
      }, timeoutMs)
      try {
        const reference = references.get(job.referenceId)
        const progress = n => {
          if (job.state === 'running' && Number.isFinite(n)) job.progress = Math.max(job.progress, Math.min(99, n))
        }
        // A misbehaving adapter must not permanently block the queue. Real adapters
        // must terminate their worker on abort; a late result cannot be published.
        const aborted = new Promise((_, reject) => signal.addEventListener('abort', () => {
          // Give cooperative adapters a chance to finish their abort cleanup.
          if (adapter.waitForExit) return
          grace = setTimeout(() => reject(signal.reason), 100)
        }, { once: true }))
        const wav = await Promise.race([aborted, adapter({ ...status(job.id), reference,
          audio: references.audio(reference.id), signal, progress })])
        if (!signal.aborted) {
          job.ms = duration(wav)
          job.wav = Buffer.from(wav)
          job.progress = 100
          job.state = 'candidate'
        }
      } catch (e) {
        if (!signal.aborted) { job.state = 'failed'; job.error = e.publicCode || 'GENERATION_FAILED' }
      } finally { clearTimeout(timer); clearTimeout(grace) }
    }
    busy = false
  }
  function enqueue({ textZh, textJa, lang, referenceId, useTranscript = false }) {
    check(typeof useTranscript === 'boolean', 'INVALID_MODE')
    check(text(textZh) && language(lang) && (textJa === undefined || text(textJa) || textJa === ''), 'INVALID_DIALOGUE')
    check(lang !== 'ja' || text(textJa), 'TRANSLATION_REQUIRED')
    check(references.get(referenceId).lang === lang, 'LANGUAGE_MISMATCH')
    for (const [id, job] of jobs) {
      if (Date.now() - job.created > 900000 && !['queued', 'running'].includes(job.state)) jobs.delete(id)
    }
    if (jobs.size >= 16) {
      const old = [...jobs.values()].find(j => !['queued', 'running', 'candidate'].includes(j.state))
      if (old) jobs.delete(old.id)
    }
    check(jobs.size < 16, 'QUEUE_FULL', 429)
    const id = randomUUID()
    jobs.set(id, { id, textZh, textJa, lang, referenceId, useTranscript, state: 'queued', progress: 0,
      created: Date.now(), controller: new AbortController(), previous: storage.get(textZh)?.[lang] })
    queueMicrotask(pump)
    return status(id)
  }
  function audio(id) {
    const job = find(id)
    check(job.state === 'candidate', 'NOT_CANDIDATE', 409)
    return job.wav
  }
  function confirm(id) {
    const job = find(id)
    const wav = audio(id)
    check(storage.get(job.textZh)?.[job.lang] === job.previous, 'CLIP_CHANGED', 409)
    storage.put(job.textZh, job.lang, wav, job.ms, job.textJa)
    job.state = 'saved'
    delete job.wav
    return status(id)
  }
  return { enqueue, status, cancel, audio, confirm, active: () => busy || [...jobs.values()].some(j => j.state === 'queued') }
}
