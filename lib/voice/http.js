import { createVoiceStorage } from './storage.js'
import { realAdapter, deployedEngine, engineRoot, realRunner } from './real.js'
import { createInstaller } from './installer.js'
import fs from 'node:fs'
import path from 'node:path'
import { consumeDirectory, probe, validateRoot } from './engine.js'
import { createPrts } from './prts.js'
import { createReferences } from './references.js'
import { createGenerator } from './generator.js'
import { check, duration, maxAudio, text, language, isId } from './validation.js'
import { URL_PREFIX } from '../../assets/src/shared/protocol.js'

export const voiceBase = URL_PREFIX + '/voice/'

function authorize(req, allowDesktopForward) {
  const { host, origin, 'sec-fetch-site': site } = req.headers
  // DSH forwardWebRequest checks dsh-app://app, strips Origin and Fetch-Site,
  // then supplies the host cookie. The non-simple header blocks plain HTML forms;
  // authentication stays with DSH and the outer route fence, not this marker.
  const forwarded = allowDesktopForward && origin === undefined && site === undefined &&
    req.headers.cookie?.trim() && req.headers['x-dsh-voice'] === '1'
  const sameOrigin = (origin === 'http://' + host || origin === 'https://' + host) &&
    (site === undefined || site === 'same-origin')
  check(/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host) &&
    (sameOrigin || forwarded), 'LOCAL_ORIGIN_REQUIRED', 403)
}
async function body(req, upload) {
  const type = req.headers['content-type'] || ''
  const multipart = upload && /^multipart\/form-data;/i.test(type)
  const limit = (multipart ? maxAudio : 0) + 16384
  check(!(Number(req.headers['content-length']) > limit), 'BODY_TOO_LARGE', 413)
  const parts = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) { req.resume(); check(false, 'BODY_TOO_LARGE', 413) }
    parts.push(chunk)
  }
  if (!size) return {}
  const bytes = Buffer.concat(parts)
  check(multipart || /^application\/json(?:;|$)/i.test(type), 'UNSUPPORTED_TYPE', 415)
  try {
    if (multipart) {
      const form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData()
      const { audio, ...fields } = Object.fromEntries(form)
      return { ...fields, wav: Buffer.from(await audio.arrayBuffer()) }
    }
    const data = JSON.parse(bytes.toString())
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch { /* generic message: never expose file paths or parser input */ }
  check(false, 'INVALID_BODY')
}

function sendAudio(req, res, audio) {
  const size = audio.length
  res.setHeader('Content-Type', 'audio/wav')
  res.setHeader('Accept-Ranges', 'bytes')
  // Chromium requests a single byte range for metadata and seeking.
  const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '')
  if (range && (range[1] || range[2]) && !req.headers['if-range']) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size, 'Content-Length': 0 })
      return res.end()
    }
    res.statusCode = 206
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    audio = audio.subarray(start, end + 1)
  }
  res.setHeader('Content-Length', audio.length)
  res.end(audio)
}

// Detached Electron windows read published clips only. Host owns all mutations.
export function voiceHandler(home, options = {}) {
  const storage = createVoiceStorage(home)
  const references = createReferences(storage.root)
  const prts = createPrts(options.prts)
  const external = options.external === true && !options.readOnly
  const engine = external ? { adapter: realAdapter(options), timeoutMs: 300000 } : {}
  const jobs = createGenerator({ ...engine, ...options, storage, references })
  let installer
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (status, data) => {
      res.statusCode = status
      if (Buffer.isBuffer(data)) return sendAudio(req, res, data)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(data))
    }
    try {
      const method = req.method
      const url = req.url.split('?')[0]
      check(url.startsWith(voiceBase) && !/[%\\]|\.\./.test(url), 'BAD_PATH')
      const route = url.slice(voiceBase.length)
      if (route === 'manifest.json' || route.startsWith('audio/')) {
        check(method === 'GET', 'METHOD_NOT_ALLOWED', 405)
        if (route === 'manifest.json') return send(200, storage.list())
        const name = route.slice(6)
        check(Object.values(storage.list()).some(row => row.zh === name || row.ja === name), 'CLIP_NOT_FOUND', 404)
        return send(200, await storage.audio(name))
      }
      check(!options.readOnly, 'HOST_ONLY', 403)
      if (method !== 'GET' || req.headers.origin || req.headers['sec-fetch-site'] === 'cross-site') authorize(req, options.allowDesktopForward)
      if (route === 'prts') {
        check(method === 'GET', 'METHOD_NOT_ALLOWED', 405)
        return send(200, { items: await prts() })
      }
      const data = method === 'GET' ? {} : await body(req, route === 'references' || route === 'clips')
      const action = method + ' ' + route
      if (route.startsWith('engine') || action === 'POST jobs') {
        installer ||= createInstaller(home, external ? { runner:realRunner, checkpoint:'.voice-conda-install.json' } : options)
      }
      if (action === 'GET engine') {
        let info = installer.status()
        if (external && info.state === 'absent') info = deployedEngine()
        if (!info.environment) {
          const parent = external ? path.dirname(engineRoot) : home
          const probeAt = fs.existsSync(parent) ? parent : path.parse(path.resolve(parent)).root
          info.environment = await (options.inspect || probe)(path.join(probeAt,'closure-voice-engine'))
        }
        return send(200, info)
      }
      if (action === 'POST engine/install') {
        check(data.consent === true && data.mock === !external && !data.path && !data.root, 'CONSENT_REQUIRED')
        if (external) {
          check(data.useDefault === true && !data.ticket, 'FIXED_PREFIX_REQUIRED')
          check(!fs.existsSync(engineRoot), 'ROOT_EXISTS',409)
          validateRoot(home,engineRoot)
          fs.mkdirSync(path.dirname(engineRoot),{recursive:true})
          return send(202, installer.install(engineRoot))
        }
        const target = data.useDefault === true && !data.ticket ? path.join(home,'closure-voice-engine') : consumeDirectory(home, data.ticket)
        return send(202, installer.install(target))
      }
      if (action === 'POST engine/retry') return send(202, installer.retry())
      if (action === 'POST engine/cancel') return send(202, installer.cancel())
      if (action === 'DELETE engine') {
        check(!external, 'EXTERNAL_ENGINE',409)
        check(!jobs.active(), 'JOBS_ACTIVE', 409)
        return send(200, await installer.uninstall())
      }
      if (action === 'GET references') return send(200, references.list())
      if (action === 'POST references') {
        if (data.source === 'prts') references.importPrts()
        check(data.consent === 'true', 'CONSENT_REQUIRED')
        return send(201, references.add(data))
      }
      if (action === 'DELETE references') return send(200, references.remove(data.id))
      if (action === 'POST jobs') {
        if (external) check(data.mock === false && deployedEngine().state === 'ready', 'ENGINE_NOT_READY', 409)
        else check(data.mock === true && installer.status().state === 'ready', 'MOCK_ENGINE_NOT_READY', 409)
        return send(202, jobs.enqueue(data))
      }
      const [group, id, suffix] = route.split('/')
      if (isId(id) && route === group + '/' + id + '/audio' && method === 'GET') {
        if (group === 'references') return send(200, references.audio(id))
        if (group === 'jobs') return send(200, jobs.audio(id))
      }
      if (isId(id) && group === 'jobs' && suffix === undefined) {
        if (method === 'GET') return send(200, jobs.status(id))
        if (method === 'DELETE') return send(200, jobs.cancel(id))
      }
      if (action === 'PUT clips' && data.jobId) return send(200, jobs.confirm(data.jobId))
      if (['PUT clips', 'DELETE clips', 'POST clips/rollback'].includes(action)) {
        const { textZh, lang, wav, previous } = data
        check(text(textZh) && language(lang), 'INVALID_DIALOGUE')
        check((storage.get(textZh)?.[lang] || '') === (previous ?? ''), 'CLIP_CHANGED', 409)
        const ok = method === 'PUT' ? storage.put(textZh, lang, wav, duration(wav)) :
          method === 'DELETE' ? storage.remove(textZh, lang) : storage.rollback(textZh, lang)
        check(ok, 'CLIP_NOT_FOUND', 404)
        return send(200, storage.list())
      }
      check(false, 'NOT_FOUND', 404)
    } catch (e) {
      send(e.status || (e.code === 'ENOENT' ? 404 : 500), { error: e.publicCode || (e.code === 'ENOENT' ? 'NOT_FOUND' : 'VOICE_IO') })
    }
  }
}
