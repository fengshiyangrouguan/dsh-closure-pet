// dsh-closure-pet — 宿主：HTTP 路由与静态资源
//
// 注册 /ping、/state、/config、/hardware、/assets/*。
// DSH 0.2 使用 connection 栅栏；0.3 由 webServer 鉴权并传入 peer。

import fs from 'node:fs/promises'
import path from 'node:path'

import { computePeriod, nextPeriodChangeAt, holidaysOutdated, HOLIDAY_VALLEY } from './period.js'
import { voiceHandler, voiceBase } from './voice/http.js'
import { SCHEMA_VERSION, URL_PREFIX, HARDWARE_PATH, normalizeSettings } from '../assets/src/shared/protocol.js'
import { createHardwareSampler } from './hardware.js'

const CONTENT_TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.atlas': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.ogg': 'audio/ogg',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

/** 只认回环主机名；用于拒绝 DNS 重绑定与跨站写入。 */
export function isLoopbackHostname(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!m) return false
  return Number(m[1]) === 127 && [m[2], m[3], m[4]].every((x) => Number(x) <= 255)
}

export function createRoutes(opts) {
  const ctx = opts.ctx
  const store = opts.store
  const runtime = store.runtime
  const packageRoot = opts.packageRoot
  const assetRoot = opts.assetRoot
  const pluginName = opts.pluginName
  const pluginVersion = opts.version

  const bootedAt = Date.now()
  const hardware = createHardwareSampler({ log: (msg) => console.info('[closure-pet] ' + msg) })
  const disposers = []
  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try { dispose() } catch (err) { /* 插件销毁阶段的清理失败不该再抛 */ }
    }
  })

  const hostFence = (() => {
    try {
      const conn = typeof ctx.get === 'function' ? ctx.get('connection') : ctx.connection
      return conn && typeof conn.requestRejection === 'function' ? conn : null
    } catch (err) { return null }
  })()

  /** 返回 true 表示已拒绝并结束响应。 */
  function reject(req, res, peer) {
    const deny = (code) => {
      try { res.statusCode = code; res.end() } catch (err) { /* 已断开 */ }
      return true
    }
    try {
      const headers = req.headers || {}
      const site = String(headers['sec-fetch-site'] || '').toLowerCase()
      const write = !['GET', 'HEAD'].includes(req.method)
      if (site === 'cross-site' || (write && site === 'same-site')) return deny(403)
      const host = String(headers.host || '').toLowerCase()
      const authority = new URL('http://' + host)
      if (!host || /[\s,/@?#\\]/.test(host)) return deny(403)
      const origin = headers.origin
      if (origin !== undefined) {
        const url = new URL(origin)
        if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) return deny(403)
        // 只接受已鉴权、回环反代覆盖的单值转发头，不信任来自公网的任意别名。
        const localProxy = !hostFence && peer && isLoopbackHostname(authority.hostname) &&
          isLoopbackHostname(req.socket?.remoteAddress)
        const forwarded = localProxy && headers['x-forwarded-host']
        const expected = forwarded ? String(forwarded).toLowerCase() : host
        if (url.host !== expected) return deny(403)
      }
      // 0.3 required 路由的第三参数来自宿主，不从客户端请求头推断身份。
      if (!hostFence) return peer || isLoopbackHostname(authority.hostname) ? false : deny(403)
      const code = hostFence.requestRejection(req)
      if (code === undefined || code === null || code === false) return false
      return deny(typeof code === 'number' ? code : 403)
    } catch (err) {
      return deny(403) // 校验器自己出错 → fail closed
    }
  }

  function register(route) {
    const inner = route.handler
    const wrapped = { ...route, handler: async (req, res, peer) => {
      if (reject(req, res, peer)) return
      try {
        return await inner(req, res)
      } catch (err) {
        console.warn('[closure-pet] 路由处理失败 ' + route.path + '：' + String((err && err.message) || err))
        try { res.statusCode = 500; res.end('internal error') } catch (e2) { /* 已断开 */ }
      }
    } }
    disposers.push(ctx.webServer.register(wrapped))
  }

  function send(res, status, type, body) {
    res.statusCode = status
    res.setHeader('Content-Type', type)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.end(body)
  }

  async function serveFile(res, file) {
    let bytes
    try {
      bytes = await fs.readFile(file)
    } catch (err) {
      send(res, 404, 'text/plain; charset=utf-8', 'not found')
      return
    }
    send(res, 200, CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', bytes)
  }

  // 探针：证明宿主侧路由活着。
  register({
    kind: 'exact',
    path: URL_PREFIX + '/ping',
    handler: async (req, res) => {
      const payload = {
        ok: true,
        plugin: pluginName,
        version: pluginVersion,
        uptimeMs: Date.now() - bootedAt,
        node: process.versions.node,
        electron: process.versions.electron || null,
        resourcePath: packageRoot,
        routes: [`${URL_PREFIX}/ping`, `${URL_PREFIX}/state`, `${URL_PREFIX}/config`, HARDWARE_PATH, `${URL_PREFIX}/assets/*`],
        ts: new Date().toISOString(),
      }
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify(payload, null, 2))
    },
  })

  // 前端挂件脚本不再由宿主注入：客户端 bundle 自己完成挂载。

  // ————————————————————— 状态聚合 —————————————————————
  // 前端每秒轮询，字段全部是"当前值 + 计数器"，前端靠计数器增量识别事件。
  register({
    kind: 'exact',
    path: URL_PREFIX + '/state',
    handler: (req, res) => {
      const payload = {
        seq: runtime.seq,
        schemaVersion: SCHEMA_VERSION,
        ts: Date.now(),
        period: runtime.period,
        periodSeq: runtime.periodSeq,
        periodChangedAt: runtime.periodChangedAt,
        periodNextChangeAt: nextPeriodChangeAt(),
        periodHolidays: Object.keys(HOLIDAY_VALLEY),
        holidaysOutdated: holidaysOutdated(),
        work: { mode: runtime.workMode, since: runtime.workSince },
        tools: { ...runtime.tools },
        errors: { ...runtime.errors },
        pendingApprovals: [...runtime.pendingApprovals.values()],
        turnEnd: { seq: runtime.turnEndSeq, ...(runtime.turnEnd || {}) },
        topUpSeq: runtime.topUpSeq,
        topUpAt: runtime.topUpAt,
        agentRunning: runtime.agentRunning,
        balance: runtime.balance,
        spend: {
          day: runtime.spend.day,
          today: Number(runtime.spend.today.toFixed(6)),
          tokensToday: runtime.spend.tokensToday,
          turn: runtime.spend.turn,
          turnAmount: Number(runtime.spend.turnAmount.toFixed(6)),
          turnTokens: runtime.spend.turnTokens,
          lastTurn: runtime.spend.lastTurn,
          // 使用源拆分（当日累计，按花费降序；前端只取前几条）
          sources: Object.keys(runtime.spend.bySource || {})
            .map((k) => {
              const r = runtime.spend.bySource[k] || {}
              return {
                provider: String(r.provider || '未知'),
                model: String(r.model || '未知'),
                cost: Number(Number(r.cost || 0).toFixed(6)),
                tokens: Number(r.tokens) || 0,
              }
            })
            .filter((r) => r.cost > 0)
            .sort((a, b) => b.cost - a.cost)
            .slice(0, 8),
        },
        config: { lowThreshold: Number(runtime.settings.lowThreshold) || 10 },
      }
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify(payload))
    },
  })

  // 设置读写：前端把改动用 PUT 传过来，宿主落盘到 $DSH_HOME/.dshcl.json
  register({
    kind: 'exact',
    path: URL_PREFIX + '/config',
    handler: async (req, res) => {
      const method = String(req.method || 'GET').toUpperCase()
      if (method === 'GET') {
        const body = JSON.stringify({ ok: true, version: SCHEMA_VERSION, settings: runtime.settings, spend: runtime.spend })
        send(res, 200, 'application/json; charset=utf-8', body)
        return
      }
      if (method !== 'PUT' && method !== 'POST') {
        send(res, 405, 'text/plain; charset=utf-8', 'method not allowed')
        return
      }
      let raw = ''
      try {
        raw = await new Promise((resolve, rejectBody) => {
          let size = 0
          const chunks = []
          req.on('data', (c) => {
            size += c.length
            // A single dialogue pool can hold 40 × 200 multibyte characters.
            if (size > 48 * 1024) { rejectBody(new Error('body too large')); req.destroy(); return }
            chunks.push(c)
          })
          req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
          req.on('error', rejectBody)
        })
      } catch (err) {
        send(res, 400, 'text/plain; charset=utf-8', 'bad body')
        return
      }
      let patch = null
      try { patch = JSON.parse(raw) } catch (err) { patch = null }
      if (!patch || typeof patch !== 'object') {
        send(res, 400, 'text/plain; charset=utf-8', 'bad json')
        return
      }
      const s = patch.settings && typeof patch.settings === 'object' ? patch.settings : patch
      Object.assign(runtime.settings, normalizeSettings(s, runtime.settings))
      store.bump()
      try { await store.writeConfigNow() } catch (err) {}
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, version: SCHEMA_VERSION, settings: runtime.settings }))
    },
  })

  // 系统级桌面副窗：独立 Electron 置顶窗。desktopWindow 是与网页层 enabled 分开的开关。
  const desktop = opts.desktop || null
  function persistDesktopWindow(on) {
    try {
      runtime.settings.desktopWindow = !!on
      store.writeConfigNow()
    } catch (err) { /* 持久化失败不阻断启停 */ }
  }
  function jsonReply(res, code, obj) {
    send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj))
  }
  register({
    kind: 'exact',
    path: URL_PREFIX + '/desktop/health',
    handler: (req, res) => {
      jsonReply(res, 200, { ok: true, desktop: desktop ? desktop.status() : null })
    },
  })
  register({
    kind: 'exact',
    path: URL_PREFIX + '/desktop/start',
    handler: async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') { send(res, 405, 'text/plain; charset=utf-8', 'method not allowed'); return }
      if (!desktop) { jsonReply(res, 503, { ok: false, error: 'desktop manager unavailable' }); return }
      persistDesktopWindow(true)
      const result = await desktop.start()
      jsonReply(res, result.ok ? 200 : 503, result)
    },
  })
  register({
    kind: 'exact',
    path: URL_PREFIX + '/desktop/stop',
    handler: async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') { send(res, 405, 'text/plain; charset=utf-8', 'method not allowed'); return }
      persistDesktopWindow(false)
      const result = desktop ? await desktop.stop() : { ok: true }
      jsonReply(res, 200, result)
    },
  })

  // 硬件挂牌：CPU / 内存 / GPU 读一次；采集失败降级为空读数，不返回 500。
  register({
    kind: 'exact',
    path: HARDWARE_PATH,
    handler: async (req, res) => {
      if (String(req.method || 'GET').toUpperCase() !== 'GET') {
        send(res, 405, 'text/plain; charset=utf-8', 'method not allowed')
        return
      }
      let sample
      try {
        sample = await hardware.sample()
      } catch (err) {
        sample = { ok: true, at: Date.now(), cpu: null, mem: null, gpus: [], gpuError: String((err && err.message) || err) }
      }
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify(sample))
    },
  })

  // 峰谷边沿：15s 检查一次（时段切换是整点，不需要更密）
  const periodTimer = setInterval(() => {
    try {
      const next = computePeriod()
      if (next === runtime.period) return
      runtime.period = next
      runtime.periodChangedAt = Date.now()
      runtime.periodSeq++
      store.bump()
    } catch (err) {}
  }, 15000)
  disposers.push(() => clearInterval(periodTimer))

  // 余额轮询：60s 一次
  function pollBalanceTick() {
    let account = null
    try {
      account = typeof ctx.get === 'function' ? ctx.get('deepseekAccount') : null
    } catch (err) { account = null }
    return store.pollBalance(account).catch(() => {})
  }
  const firstBalanceTimer = setTimeout(pollBalanceTick, 2500)
  const balanceTimer = setInterval(pollBalanceTick, 60000)
  disposers.push(() => { clearTimeout(firstBalanceTimer); clearInterval(balanceTimer) })

  // 静态资源前缀（视频 / 字体 / 音频）。
  // ⚠️ 前缀**不能带尾斜杠**：DSH 的 webServer 判定条件是
  //    `pathname === prefix || pathname.startsWith(prefix + '/')`
  //    注册成 '/dsh-closure/assets/' 时，'/dsh-closure/assets/audio/x.ogg' 永远匹配不到（会 404）。
  function serveTree(basePath, rootDir) {
    register({
      kind: 'prefix',
      path: basePath,
      handler: (req, res) => {
        let rel
        try {
          rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
            .slice(basePath.length)
            .replace(/^\/+/, '')
        } catch (err) {
          send(res, 400, 'text/plain; charset=utf-8', 'bad path')
          return
        }
        if (!rel) {
          send(res, 404, 'text/plain; charset=utf-8', 'not found')
          return
        }
        const file = path.resolve(rootDir, rel)
        if (file !== rootDir && !file.startsWith(rootDir + path.sep)) {
          send(res, 403, 'text/plain; charset=utf-8', 'forbidden')
          return
        }
        return serveFile(res, file)
      },
    })
  }
  if (opts.dshHome) register({ kind: 'prefix', path: voiceBase.slice(0, -1), handler: voiceHandler(opts.dshHome, {
    allowDesktopForward: true,
    external: process.env.DSH_CLOSURE_VOICE_ENGINE === 'conda',
  }) })
  serveTree(URL_PREFIX + '/assets', assetRoot)

  console.info('[closure-pet] 路由已注册：' + URL_PREFIX + '/ping, /state, /config, /hardware, /assets/*'
    + (hostFence ? '' : '（使用 webServer 鉴权，无 peer 时仅允许回环 Host）'))

  return { disposers }
}
