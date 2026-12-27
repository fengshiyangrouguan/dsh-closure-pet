'use strict'
// 副窗内置回环 HTTP：承接桌宠客户端所需的 /dsh-closure/*。
// 与 DSH 宿主不同：这里没有真实计费/账号，/state 返回空闲态；配置直接读写共享
// $DSH_HOME/.dshcl.json，但桌面渲染层的 enabled/desktopWindow 不回写——副窗有
// 独立的生命周期开关，DSH 内“启用桌宠”不控制副窗进程（参照 dsh-copy-toast）。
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

function handleConfigGet(res) {
  const cfg = C.readConfigFile()
  const settings = Object.assign({}, cfg.settings || {})
  // 副窗始终呈现桌宠本体：网页覆盖层的 enabled=false 不应让独立副窗空白。
  settings.enabled = true
  sendJson(res, 200, { ok: true, version: cfg.version || 1, settings: settings, spend: cfg.spend || {} })
}

function handleConfigPut(req, res) {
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
    // 副窗不回写这两个开关：enabled 属于 DSH 网页层，desktopWindow 由宿主 /desktop 路由管理。
    delete patch.enabled
    delete patch.desktopWindow
    // 这两项只在 DSH 设置页编辑，副窗保存其他设置时不要覆盖。
    delete patch.workSchedule
    delete patch.offwork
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
  let voice
  const server = http.createServer(async function (req, res) {
    try {
      const u = new URL(req.url, 'http://127.0.0.1')
      const p = decodeURIComponent(u.pathname)
      const method = (req.method || 'GET').toUpperCase()
      if (p.startsWith(C.PREFIX + '/voice/')) {
        const local = '127.0.0.1:' + server.address().port
        if (req.headers.host !== local || (req.headers.origin && req.headers.origin !== 'http://' + local)) {
          res.statusCode = 403; return res.end()
        }
        if (!voice) voice = (await import('../../lib/voice/http.js')).voiceHandler(C.DSH_HOME, { readOnly: true })
        return await voice(req, res)
      }
      if (p === C.PREFIX + '/ping') { const addr = server.address(); return sendJson(res, 200, { ok: true, plugin: 'dsh-closure-pet', mode: 'desktop', pid: process.pid, port: addr ? addr.port : 0 }) }
      if (p === C.PREFIX + '/state') return sendJson(res, 200, C.idleState())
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
        if (method === 'GET') return handleConfigGet(res)
        if (method === 'PUT' || method === 'POST') return handleConfigPut(req, res)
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
