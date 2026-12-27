'use strict'
// 桌面桌宠内置回环 HTTP：承接客户端所需的 /dsh-closure/*。
// 宿主在桌面显示范围下把真实状态快照推送到 /desktop/state；这里短期缓存并供
// /dsh-closure/state 读取，让桌面桌宠与窗口内共享互动、余额彩蛋与峰谷贴纸数据。
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const C = require('./paths.cjs')

// 复用宿主同一份 ESM 硬件采样器（CPU/内存/nvidia-smi），副窗挂牌与 DSH 内数据一致。
let hwSamplerPromise = null
function getHardwareSampler() {
  if (!hwSamplerPromise) {
    const hwUrl = pathToFileURL(path.join(C.PKG_ROOT, 'lib', 'hardware.js')).href
    hwSamplerPromise = import(hwUrl)
      .then((m) => m.createHardwareSampler({ log: C.log }))
      .catch((e) => {
        C.log('hardware sampler import failed: ' + (e && e.message))
        hwSamplerPromise = null
        return null
      })
  }
  return hwSamplerPromise
}

function send(res, code, type, body) {
  res.statusCode = code
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.end(body)
}
function sendJson(res, code, obj) { send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj)) }

function serveStatic(res, relPath) {
  let file = null
  if (relPath === '/' || relPath === '/index.html') file = path.join(__dirname, 'desktop.html')
  else if (relPath === C.PREFIX + '/desktop-pet.js') file = path.join(C.PKG_ROOT, 'lib', 'desktop-pet.js')
  else if (relPath.startsWith(C.PREFIX + '/assets/')) file = path.join(C.PKG_ROOT, 'assets', relPath.slice((C.PREFIX + '/assets/').length))
  else if (relPath.startsWith('/assets/')) file = path.join(C.PKG_ROOT, 'assets', relPath.slice('/assets/'.length))
  if (!file) { send(res, 404, 'text/plain; charset=utf-8', 'not found'); return }
  const resolved = path.resolve(file)
  const allowedRoots = [path.resolve(C.PKG_ROOT), path.resolve(__dirname)]
  if (!allowedRoots.some(function (root) { return resolved === root || resolved.startsWith(root + path.sep) })) {
    send(res, 403, 'text/plain; charset=utf-8', 'forbidden'); return
  }
  fs.readFile(resolved, function (err, bytes) {
    if (err) { send(res, 404, 'text/plain; charset=utf-8', 'not found'); return }
    send(res, 200, C.MIME[path.extname(resolved).toLowerCase()] || 'application/octet-stream', bytes)
  })
}

function readDiskConfig() {
  const cfg = C.readConfigFile()
  const settings = Object.assign({}, cfg.settings || {})
  // 与 DSH 宿主一致：enabled 是总开关，displayScope 是唯一显示范围。
  // 旧配置没有 displayScope：保留“任一处曾开启则总开关为开”，范围按升级默认值选窗口。
  const hasScope = settings.displayScope === 'window' || settings.displayScope === 'desktop'
  const enabled = hasScope ? settings.enabled !== false : (settings.enabled !== false || settings.desktopWindow === true)
  settings.enabled = enabled
  settings.displayScope = hasScope ? settings.displayScope : 'window'
  delete settings.desktopWindow
  return { ok: true, version: cfg.version || 1, settings: settings, spend: cfg.spend || {} }
}

function handleConfigPut(req, res, config) {
  let raw = ''
  let size = 0
  req.on('data', function (chunk) {
    size += chunk.length
    if (size > 1024 * 1024) { req.destroy(); return }
    raw += chunk
  })
  req.on('end', function () {
    let body = null
    try { body = JSON.parse(raw) } catch (e) { body = null }
    if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'bad json' }); return }
    const patch = body.settings && typeof body.settings === 'object' ? body.settings : body
    // 总开关与显示范围只由 DSH 宿主管理，桌面渲染层不自行切换。
    delete patch.enabled
    delete patch.desktopWindow
    delete patch.displayScope
    // 这两项只在 DSH 设置页编辑，副窗保存其他设置时不要覆盖。
    delete patch.workSchedule
    delete patch.offwork
    if (config.canonical) {
      // 宿主是配置的唯一写入者。桌面端只提交差异，等下一次宿主状态中继确认。
      const revision = Math.max(config.canonical.revision || 0, config.lastRevision || 0) + 1
      config.canonical.settings = Object.assign({}, config.canonical.settings || {}, patch)
      config.canonical.revision = revision
      config.lastRevision = revision
      config.pending.push({ revision: revision, patch: patch })
      sendJson(res, 200, { ok: true, settings: config.canonical.settings, revision: revision, pending: true })
      return
    }
    // 没有宿主时的独立 helper（也用于测试/诊断）：保留原来的本地文件行为。
    const cfg = C.readConfigFile()
    cfg.version = cfg.version || 1
    cfg.settings = Object.assign({}, cfg.settings || {}, patch)
    const ok = C.writeConfigFile(cfg)
    sendJson(res, ok ? 200 : 500, { ok: ok, settings: cfg.settings })
  })
  req.on('error', function () { try { sendJson(res, 400, { ok: false }) } catch (e) {} })
}

function startServer(hooks) {
  const onReady = hooks && hooks.onReady
  const onQuit = hooks && hooks.onQuit
  const HOST_STATE_TTL_MS = 5000
  let hostState = null
  let hostStateAt = 0
  const config = { canonical: null, pending: [], lastRevision: 0 }
  function handleHostState(req, res) {
    var chunks = []
    var size = 0
    req.on('data', function (chunk) {
      size += chunk.length
      if (size > 1024 * 1024) { req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', function () {
      var body = null
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (e) { body = null }
      if (!body || typeof body !== 'object' || Array.isArray(body)) { sendJson(res, 400, { ok: false, error: 'bad json' }); return }
      // 新版宿主：{ state, config }；旧版/测试：直接发送状态本身。
      if (body.state && typeof body.state === 'object' && !Array.isArray(body.state)) {
        hostState = body.state
        if (body.config && body.config.settings && typeof body.config.settings === 'object') {
          const incoming = body.config
          const current = config.canonical
          if (!current || incoming.revision > (current.revision || 0) ||
              (incoming.revision === (current.revision || 0) && config.pending.length === 0)) {
            config.canonical = {
              settings: Object.assign({}, incoming.settings),
              revision: Number(incoming.revision) || 0,
              version: incoming.version || 1,
              spend: incoming.spend || {},
            }
          }
        }
      } else {
        hostState = body
      }
      hostStateAt = Date.now()
      const ops = config.pending.splice(0)
      sendJson(res, 200, ops.length ? { ok: true, configOps: ops } : { ok: true })
    })
    req.on('error', function () { try { sendJson(res, 400, { ok: false }) } catch (e) {} })
  }
  const server = http.createServer(function (req, res) {
    try {
      const u = new URL(req.url, 'http://127.0.0.1')
      const p = decodeURIComponent(u.pathname)
      const method = (req.method || 'GET').toUpperCase()
      if (p === C.PREFIX + '/ping') { const addr = server.address(); return sendJson(res, 200, { ok: true, plugin: 'dsh-closure-pet', mode: 'desktop', pid: process.pid, port: addr ? addr.port : 0 }) }
      if (p === '/desktop/state') {
        if (method === 'POST') return handleHostState(req, res)
        return send(res, 405, 'text/plain; charset=utf-8', 'method not allowed')
      }
      if (p === C.PREFIX + '/state') {
        if (hostState && Date.now() - hostStateAt <= HOST_STATE_TTL_MS) return sendJson(res, 200, hostState)
        return sendJson(res, 200, C.idleState())
      }
      if (p === C.PREFIX + '/hardware') {
        getHardwareSampler().then(async function (sampler) {
          if (!sampler) return sendJson(res, 200, { ok: true, at: Date.now(), cpu: null, cpuDetail: null, mem: null, gpus: [], gpuError: 'sampler-unavailable' })
          try {
            const sample = await sampler.sample()
            sendJson(res, 200, sample)
          } catch (e) {
            C.log('hardware sample failed: ' + (e && e.message))
            sendJson(res, 200, { ok: true, at: Date.now(), cpu: null, cpuDetail: null, mem: null, gpus: [], gpuError: String((e && e.message) || e) })
          }
        })
        return
      }
      if (p === '/desktop/quit' && method === 'POST') { sendJson(res, 200, { ok: true }); setTimeout(function () { if (onQuit) onQuit() }, 120); return }
      if (p === C.PREFIX + '/config') {
        if (method === 'GET') {
          if (!config.canonical) return sendJson(res, 200, readDiskConfig())
          return sendJson(res, 200, Object.assign({}, readDiskConfig(), config.canonical))
        }
        if (method === 'PUT' || method === 'POST') return handleConfigPut(req, res, config)
        return send(res, 405, 'text/plain; charset=utf-8', 'method not allowed')
      }
      if (p === '/' || p === '/index.html' || p.startsWith(C.PREFIX + '/') || p.startsWith('/assets/')) return serveStatic(res, p)
      send(res, 404, 'text/plain; charset=utf-8', 'not found')
    } catch (e) {
      C.log('server handler: ' + (e && e.stack ? e.stack : String(e)))
      try { sendJson(res, 500, { ok: false }) } catch (e2) {}
    }
  })
  server.on('error', function (e) {
    C.log('server error: ' + (e && e.message))
    if (onReady) onReady(e)
  })
  // 随机端口：避免固定端口被占用导致副窗起不来；实际端口写进 helper.json。
  server.listen(0, '127.0.0.1', function () {
    const actual = server.address().port
    C.log('listening 127.0.0.1:' + actual)
    if (onReady) onReady(null, actual, server)
  })
  return server
}

module.exports = { startServer }
