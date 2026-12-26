// dsh-closure-pet — 桌宠显示范围控制器
//
// 只有一个桌宠、一个总开关 enabled、一个显示范围 displayScope：
//   window  → 只由 DSH 窗口内前端显示；桌面 helper 必须已退出。
//   desktop → 只由系统置顶透明桌面 helper 显示；前端隐藏，并向 helper 推送宿主实时状态。
// 两处互斥由宿主串行 reconcile 保证；桌宠未关闭时不会同时出现在窗口与桌面。

import { normalizeDisplayScope, normalizeSettings } from '../assets/src/shared/protocol.js'
import { buildPetState } from './state-snapshot.js'

export function createPresenceController(opts) {
  const store = opts.store
  const desktop = opts.desktop || null
  const runtime = store.runtime
  const autoRetryMs = opts.autoRetryMs === undefined ? 15000 : Math.max(0, Number(opts.autoRetryMs) || 0)
  const relayMs = opts.relayMs === undefined ? 500 : Math.max(0, Number(opts.relayMs) || 0)
  const relayFetch = opts.fetch || globalThis.fetch
  const now = opts.now || Date.now
  let disposed = false
  let queue = Promise.resolve()
  let retryTimer = null
  let autoRetryAfter = 0
  let relayTimer = null
  let relayBusy = false

  function errorText(err) {
    return String((err && err.message) || err || 'unknown error')
  }

  /** 清理旧镜像并返回当前总开关。 */
  function normalize() {
    runtime.settings.displayScope = normalizeDisplayScope(runtime.settings.displayScope)
    delete runtime.settings.desktopWindow
    return runtime.settings.enabled !== false
  }

  function wantsDesktop() {
    return normalize() && runtime.settings.displayScope === 'desktop'
  }

  function helperInfo() {
    if (!desktop || typeof desktop.readState !== 'function') return null
    try { return desktop.readState() } catch (err) { return null }
  }

  async function pushHostState() {
    if (disposed || relayBusy || !wantsDesktop() || typeof relayFetch !== 'function') return
    const info = helperInfo()
    if (!info || !info.port) return
    relayBusy = true
    try {
      const savedRevision = Number(runtime.configRevision) || 0
      const body = JSON.stringify({
        state: (opts.buildState || buildPetState)(runtime),
        config: {
          settings: runtime.settings,
          revision: savedRevision,
          version: 1,
          spend: runtime.spend || {},
        },
      })
      const response = await relayFetch('http://127.0.0.1:' + info.port + '/desktop/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(1000),
      })
      const reply = response && response.ok ? await response.json() : null
      const ops = reply && Array.isArray(reply.configOps) ? reply.configOps : []
      if (ops.length) {
        // 桌面右键只提交差异；由宿主串行合并、落盘并把新快照发回两处界面。
        // 同一批中若配置版本已因别的来源前进，仍要应用 patch，不能因版本非连续而丢弃。
        for (const op of ops) {
          if (!op || !op.patch || typeof op.patch !== 'object') continue
          const patch = { ...op.patch }
          delete patch.enabled
          delete patch.desktopWindow
          delete patch.displayScope
          Object.assign(runtime.settings, normalizeSettings(patch, runtime.settings))
          runtime.configRevision = Math.max((Number(runtime.configRevision) || 0) + 1, Number(op.revision) || 0) + (Number(op.revision) > savedRevision ? 1 : 0)
        }
        store.bump()
        await store.writeConfigNow()
      }
    } catch (err) {
      // helper 可能正在退出或重启；缓存过期后自动回退空闲态，下个周期重试推送。
    } finally {
      relayBusy = false
    }
  }

  function startRelay() {
    if (disposed || relayTimer || relayMs <= 0 || !desktop || typeof desktop.readState !== 'function') return
    pushHostState().catch(() => {})
    relayTimer = setInterval(() => { pushHostState().catch(() => {}) }, relayMs)
    if (relayTimer && typeof relayTimer.unref === 'function') relayTimer.unref()
  }

  function stopRelay() {
    if (relayTimer) { clearInterval(relayTimer); relayTimer = null }
  }

  function resultWith(enabled, result) {
    let desktopStatus = null
    try { desktopStatus = desktop ? desktop.status() : null } catch (err) { desktopStatus = null }
    return Object.assign({}, result || {}, {
      enabled,
      displayScope: normalizeDisplayScope(runtime.settings.displayScope),
      desktop: desktopStatus,
    })
  }

  async function reconcile(force) {
    if (disposed) return resultWith(normalize(), { ok: false, error: 'presence controller disposed' })
    const on = normalize()
    if (!desktop) {
      stopRelay()
      return resultWith(on, on && wantsDesktop() ? { ok: false, error: 'desktop manager unavailable' } : { ok: true })
    }
    if (!wantsDesktop()) {
      stopRelay()
      autoRetryAfter = 0
      try {
        await desktop.stop()
        return resultWith(on, { ok: true })
      } catch (err) {
        return resultWith(on, { ok: false, error: errorText(err) })
      }
    }
    // 每次执行都读取最新设置：排队期间用户切回窗口/关闭时，绝不补启桌面桌宠。
    if (!force && typeof desktop.helperAlive === 'function' && desktop.helperAlive()) {
      autoRetryAfter = 0
      startRelay()
      return resultWith(on, { ok: true, already: true })
    }
    try {
      const result = await desktop.start()
      if (disposed) {
        try { await desktop.stop() } catch (err) {}
        return resultWith(on, { ok: false, error: 'presence controller disposed' })
      }
      if (result && result.ok) {
        autoRetryAfter = 0
        if (wantsDesktop()) startRelay()
        return resultWith(on, result)
      }
      autoRetryAfter = now() + autoRetryMs
      return resultWith(on, Object.assign({ ok: false }, result || {}, { error: (result && result.error) || '桌面桌宠未能启动' }))
    } catch (err) {
      autoRetryAfter = now() + autoRetryMs
      return resultWith(on, { ok: false, error: errorText(err) })
    }
  }

  /**
   * 把窗口内/桌面显示串行对齐到最新 enabled + displayScope。
   * enabled 布尔值仍可单独更新总开关；不传时仅按当前 runtime 设置对齐。
   */
  function apply(enabled, options) {
    if (typeof enabled === 'boolean') {
      runtime.settings.enabled = enabled
      try { store.bump() } catch (err) { /* 仅用于前端刷新，不影响控制 */ }
    } else {
      normalize()
    }
    const force = !!(options && options.force)
    const task = queue.then(() => reconcile(force))
    queue = task.then(() => undefined, () => undefined)
    return task
  }

  async function autoRetryTick() {
    if (disposed || autoRetryMs <= 0) return
    if (!wantsDesktop()) return
    if (typeof desktop.helperAlive !== 'function' || desktop.helperAlive()) return
    if (now() < autoRetryAfter) return
    await apply(undefined, { force: false })
  }

  if (autoRetryMs > 0 && desktop) {
    retryTimer = setInterval(() => { autoRetryTick().catch(() => {}) }, autoRetryMs)
    if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref()
  }

  function status() {
    const enabled = runtime.settings.enabled !== false
    let desktopStatus = null
    try { desktopStatus = desktop ? desktop.status() : null } catch (err) { desktopStatus = null }
    return {
      enabled,
      displayScope: normalizeDisplayScope(runtime.settings.displayScope),
      desktop: desktopStatus,
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (retryTimer) { clearInterval(retryTimer); retryTimer = null }
    stopRelay()
    // 插件卸载/重载时，这个宿主实例不再拥有桌面 helper，必须一并退出。
    // 否则旧实例会继续自动重试，与新实例各自拉起一个桌宠。
    if (desktop && typeof desktop.stop === 'function') {
      try { Promise.resolve(desktop.stop()).catch(() => {}) } catch (err) { /* 清理失败不阻塞卸载 */ }
    }
  }

  return { apply, status, dispose }
}
