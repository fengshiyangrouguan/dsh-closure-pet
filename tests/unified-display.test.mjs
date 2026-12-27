import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createPresenceController } from '../lib/presence.js'
import { createStore } from '../lib/store.js'
import { createLayout } from '../assets/src/ui/layout.js'
import { SETTINGS_DEFAULTS, normalizeSettings, normalizeStoredSettings, isPetVisibleOn } from '../assets/src/shared/protocol.js'

const testsDir = path.dirname(fileURLToPath(import.meta.url))

function deferred() {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}

async function waitFor(check, timeoutMs = 1200) {
  const deadline = Date.now() + timeoutMs
  while (!check()) {
    if (Date.now() >= deadline) throw new Error('timed out waiting for condition')
    await new Promise((r) => setTimeout(r, 5))
  }
}

function harness(options = {}) {
  const runtime = {
    settings: {
      enabled: options.enabled !== false,
      displayScope: options.displayScope || 'desktop',
    },
    seq: 0,
  }
  const state = { calls: [], alive: options.alive === true, starts: 0 }
  const desktop = {
    helperAlive: () => state.alive,
    async start() {
      state.calls.push('start')
      state.starts++
      const result = options.start ? await options.start(state) : { ok: true }
      if (result && result.ok) state.alive = true
      return result
    },
    async stop() {
      state.calls.push('stop')
      state.alive = false
      return { ok: true }
    },
    status: () => ({ running: state.alive }),
  }
  if (options.readState) desktop.readState = options.readState
  const store = { runtime, bump: () => { runtime.seq++ } }
  const controller = createPresenceController({
    store,
    desktop,
    autoRetryMs: options.autoRetryMs === undefined ? 0 : options.autoRetryMs,
    relayMs: options.relayMs,
    fetch: options.fetch,
    buildState: options.buildState,
    now: options.now,
  })
  return { controller, runtime, state, desktop }
}

test('单桌宠协议：只有一个总开关与互斥范围，默认仅在 DSH 窗口内显示', () => {
  assert.equal(SETTINGS_DEFAULTS.enabled, true)
  assert.equal(SETTINGS_DEFAULTS.displayScope, 'window')
  assert.equal('desktopWindow' in SETTINGS_DEFAULTS, false)

  const defaults = normalizeSettings({})
  assert.equal(defaults.enabled, true)
  assert.equal(defaults.displayScope, 'window')
  assert.equal('desktopWindow' in defaults, false)

  assert.equal(normalizeSettings({ enabled: false }).enabled, false)
  assert.equal(normalizeSettings({ enabled: false }).displayScope, 'window')
  assert.equal(normalizeSettings({ displayScope: 'desktop' }).displayScope, 'desktop')
  assert.equal(normalizeSettings({ displayScope: 'both' }).displayScope, 'window')
  assert.equal(
    normalizeSettings({ displayScope: 'invalid' }, { enabled: true, displayScope: 'desktop' }).displayScope,
    'desktop',
    '非法补丁不应破坏已有的合法范围',
  )
  const stripped = normalizeSettings({ enabled: false, desktopWindow: true, displayScope: 'desktop' })
  assert.equal(stripped.enabled, false)
  assert.equal(stripped.displayScope, 'desktop')
  assert.equal('desktopWindow' in stripped, false, '旧镜像不得继续保留或参与控制')
})

test('渲染实例可见性：桌面范围时桌面实例显示、窗口实例隐藏，总开关始终优先', async () => {
  const windowMode = { enabled: true, displayScope: 'window' }
  const desktopMode = { enabled: true, displayScope: 'desktop' }
  const offInWindow = { enabled: false, displayScope: 'window' }
  const offInDesktop = { enabled: false, displayScope: 'desktop' }

  assert.equal(isPetVisibleOn('window', windowMode), true)
  assert.equal(isPetVisibleOn('desktop', windowMode), true)
  assert.equal(isPetVisibleOn('window', desktopMode), false)
  assert.equal(isPetVisibleOn('desktop', desktopMode), true, '桌面实例不能因自己的显示范围是 desktop 而隐藏')
  assert.equal(isPetVisibleOn('window', offInWindow), false)
  assert.equal(isPetVisibleOn('desktop', offInWindow), false)
  assert.equal(isPetVisibleOn('window', offInDesktop), false)
  assert.equal(isPetVisibleOn('desktop', offInDesktop), false)

  // 防回归：两个宿主必须把正确的实例类型接入 startPet，且 applyEnabled 不再直接判断 displayScope。
  const mainSource = await fs.readFile(new URL('../assets/src/main.js', import.meta.url), 'utf8')
  const desktopSource = await fs.readFile(new URL('../assets/src/desktop-entry.js', import.meta.url), 'utf8')
  assert.match(mainSource, /export function startPet\(mountContainer, getPendingInteractions, surface\)/)
  assert.match(mainSource, /var petSurface = surface === 'desktop' \? 'desktop' : 'window'/)
  assert.match(mainSource, /var on = isPetVisibleOn\(petSurface, settings\)/)
  assert.match(desktopSource, /startPet\(mount, function \(\) \{ return \[\] \}, 'desktop'\)/)
})

test('从桌面范围切回窗口范围：宿主恢复显示前仍按真实宽高贴边，不会定位到视口外', () => {
  const previousWindow = globalThis.window
  const previousLocalStorage = globalThis.localStorage
  const storage = new Map()
  globalThis.window = { innerWidth: 1282, innerHeight: 821 }
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => { storage.set(key, String(value)) },
  }
  try {
    const style = { display: '', width: '300px', height: '253px', left: '', top: '' }
    const host = {
      style,
      get offsetWidth() { return style.display === 'none' ? 0 : parseFloat(style.width) },
      get offsetHeight() { return style.display === 'none' ? 0 : parseFloat(style.height) },
    }
    const pet = { pos: { x: 970, y: 556 }, anchor: { h: 'right', v: 'bottom' } }
    const layout = createLayout({
      host, canvas: { style: {} }, settings: { opacity: 0.9, mirror: 'auto', platePosition: 'bottom' }, pet,
    })

    // 在桌面范围下窗口实例已隐藏，此时设置变更仍会重新布局与贴边。
    style.display = 'none'
    pet.pos = { x: 500, y: 300 }
    layout.repositionForAnchor()
    assert.deepEqual(layout.size(), { w: 300, h: 253 })
    assert.deepEqual(pet.pos, { x: 970, y: 556 })
    assert.equal(style.left, '970px')
    assert.equal(style.top, '556px')

    // 恢复显示后位置仍在当前窗口内，整个桌宠可见。
    style.display = ''
    assert.ok(pet.pos.x + layout.size().w <= window.innerWidth)
    assert.ok(pet.pos.y + layout.size().h <= window.innerHeight)
  } finally {
    globalThis.window = previousWindow
    globalThis.localStorage = previousLocalStorage
  }
})

test('升级迁移：旧配置任一处开启即保留总开关，但统一回到默认的窗口内范围', () => {
  const cases = [
    [{ enabled: true, desktopWindow: false }, true, 'window'],
    [{ enabled: false, desktopWindow: true }, true, 'window'],
    [{ enabled: false, desktopWindow: false }, false, 'window'],
    [{ enabled: true, desktopWindow: true }, true, 'window'],
    [{ desktopWindow: true }, true, 'window'],
    [{}, true, 'window'],
    [{ enabled: true, desktopWindow: true, displayScope: 'desktop' }, true, 'desktop'],
    [{ enabled: false, desktopWindow: true, displayScope: 'desktop' }, false, 'desktop'],
    [{ displayScope: 'desktop' }, true, 'desktop'],
    [{ enabled: false, desktopWindow: true, displayScope: 'bad' }, true, 'window'],
  ]
  for (const [input, enabled, displayScope] of cases) {
    const migrated = normalizeStoredSettings(input)
    assert.equal(migrated.enabled, enabled, JSON.stringify(input))
    assert.equal(migrated.displayScope, displayScope, JSON.stringify(input))
    assert.equal('desktopWindow' in migrated, false, JSON.stringify(input))
  }
})

test('配置持久化：加载时迁移旧双开关，写回只保留 enabled + displayScope，并发写入按顺序落盘', async (t) => {
  const home = await fs.mkdtemp(path.join(testsDir, '.tmp-unified-'))
  t.after(() => fs.rm(home, { recursive: true, force: true }))
  const file = path.join(home, '.dshcl.json')
  await fs.writeFile(file, JSON.stringify({
    version: 1, settings: { enabled: false, desktopWindow: true, bubbleFontSize: 65 }, spend: {},
  }), 'utf8')

  const store = createStore({ dshHome: home, autoSave: false })
  await store.loadConfig()
  assert.equal(store.runtime.settings.enabled, true)
  assert.equal(store.runtime.settings.displayScope, 'window')
  assert.equal(store.runtime.settings.bubbleFontSize, 65, '无关设置应保留')
  assert.equal('desktopWindow' in store.runtime.settings, false)

  const first = store.writeConfigNow()
  store.runtime.settings.displayScope = 'desktop'
  store.runtime.settings.enabled = false
  const second = store.writeConfigNow()
  await Promise.all([first, second])
  const saved = JSON.parse(await fs.readFile(file, 'utf8'))
  assert.equal(saved.settings.enabled, false)
  assert.equal(saved.settings.displayScope, 'desktop')
  assert.equal('desktopWindow' in saved.settings, false)
  assert.equal(saved.settings.bubbleFontSize, 65)

  const reloaded = createStore({ dshHome: home, autoSave: false })
  await reloaded.loadConfig()
  assert.equal(reloaded.runtime.settings.enabled, false)
  assert.equal(reloaded.runtime.settings.displayScope, 'desktop')

  const freshHome = await fs.mkdtemp(path.join(testsDir, '.tmp-unified-'))
  t.after(() => fs.rm(freshHome, { recursive: true, force: true }))
  const fresh = createStore({ dshHome: freshHome, autoSave: false })
  await fresh.loadConfig()
  assert.equal(fresh.runtime.settings.enabled, true)
  assert.equal(fresh.runtime.settings.displayScope, 'window')
})

test('显示控制器：选择桌面才启动 helper，切回窗口会退出桌面；总开关关闭两处都不显示', async (t) => {
  const h = harness({ displayScope: 'desktop' })
  t.after(() => h.controller.dispose())
  let result = await h.controller.apply()
  assert.equal(result.ok, true)
  assert.equal(result.enabled, true)
  assert.equal(result.displayScope, 'desktop')
  assert.deepEqual(result.desktop, { running: true })
  assert.equal('desktopWindow' in result, false)
  assert.deepEqual(h.state.calls, ['start'])
  assert.equal(h.state.alive, true)
  assert.equal('desktopWindow' in h.runtime.settings, false)

  result = await h.controller.apply()
  assert.equal(result.already, true)
  assert.equal(h.state.starts, 1, '已在桌面运行时不应重复启动')

  h.runtime.settings.displayScope = 'window'
  result = await h.controller.apply()
  assert.equal(result.ok, true)
  assert.equal(result.enabled, true)
  assert.equal(result.displayScope, 'window')
  assert.deepEqual(h.state.calls, ['start', 'stop'])
  assert.equal(h.state.alive, false)

  h.runtime.settings.displayScope = 'desktop'
  result = await h.controller.apply()
  assert.equal(result.ok, true)
  assert.equal(h.state.alive, true)
  assert.deepEqual(h.state.calls, ['start', 'stop', 'start'])

  result = await h.controller.apply(false)
  assert.equal(result.ok, true)
  assert.equal(result.enabled, false)
  assert.equal(result.displayScope, 'desktop')
  assert.equal(h.state.alive, false)
  assert.deepEqual(h.state.calls, ['start', 'stop', 'start', 'stop'])

  result = await h.controller.apply(true)
  assert.equal(result.ok, true)
  assert.equal(result.enabled, true)
  assert.equal(result.displayScope, 'desktop')
  assert.equal(h.state.alive, true, '重新开启总开关后回到用户选择的桌面范围')
})

test('显示控制器：窗口模式不会启动桌面 helper，即使有遗留 helper 也会被停掉', async (t) => {
  const h = harness({ displayScope: 'window', alive: true })
  t.after(() => h.controller.dispose())
  let result = await h.controller.apply()
  assert.equal(result.ok, true)
  assert.equal(result.enabled, true)
  assert.equal(result.displayScope, 'window')
  assert.equal('desktopWindow' in result, false)
  assert.deepEqual(h.state.calls, ['stop'])
  assert.equal(h.state.alive, false)
  assert.equal(h.state.starts, 0)

  h.runtime.settings.displayScope = 'window'
  result = await h.controller.apply()
  assert.equal(result.ok, true)
  assert.equal(h.state.starts, 0)
})

test('显示控制器：桌面启动在途时切回窗口或关闭，完成后不会补启旧桌宠', async (t) => {
  const gate = deferred()
  const h = harness({ displayScope: 'desktop', start: async () => { await gate.promise; return { ok: true } } })
  t.after(() => h.controller.dispose())
  const first = h.controller.apply()
  while (h.state.starts === 0) await new Promise((r) => setImmediate(r))
  h.runtime.settings.displayScope = 'window'
  const second = h.controller.apply()
  gate.resolve()
  const [r1, r2] = await Promise.all([first, second])
  assert.equal(r1.ok, true)
  assert.equal(r2.ok, true)
  assert.equal(r2.displayScope, 'window')
  assert.deepEqual(h.state.calls, ['start', 'stop'])
  assert.equal(h.state.alive, false)
  assert.equal(h.runtime.settings.displayScope, 'window')

  const pending = harness({ displayScope: 'desktop' })
  t.after(() => pending.controller.dispose())
  const on = pending.controller.apply(true)
  const off = pending.controller.apply(false)
  await Promise.all([on, off])
  assert.equal(pending.state.starts, 0, '关闭在队列中先生效时，不能先启动再停止')
  assert.equal(pending.state.alive, false)
  assert.equal(pending.runtime.settings.enabled, false)
})

test('显示控制器：桌面启动失败会保留桌面选择并自动重试，成功后停止重试', async (t) => {
  const h = harness({
    displayScope: 'desktop',
    autoRetryMs: 15,
    start: async (state) => state.starts === 1 ? { ok: false, error: 'display unavailable' } : { ok: true },
  })
  t.after(() => h.controller.dispose())
  const first = await h.controller.apply()
  assert.equal(first.ok, false)
  assert.equal(first.error, 'display unavailable')
  assert.equal(first.enabled, true)
  assert.equal(first.displayScope, 'desktop')
  assert.equal(h.runtime.settings.displayScope, 'desktop')
  assert.equal(h.state.alive, false)
  await waitFor(() => h.state.alive)
  assert.ok(h.state.starts >= 2)
  const count = h.state.starts
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(h.state.starts, count, '已启动后停止自动重试')
})

test('显示控制器：只有桌面范围会向 helper 推送实时状态，切回窗口或关闭立即停推', async (t) => {
  const posts = []
  let snapshot = { seq: 1, period: 'valley', balance: { ok: true, total: 88.5 }, turnEnd: { seq: 4 } }
  const fakeFetch = async (url, opts) => {
    posts.push({ url, method: opts.method, headers: opts.headers, body: JSON.parse(opts.body), hasSignal: !!opts.signal })
    return { ok: true }
  }
  const h = harness({
    displayScope: 'window',
    relayMs: 15,
    readState: () => ({ port: 48123 }),
    fetch: fakeFetch,
    buildState: () => snapshot,
  })
  t.after(() => h.controller.dispose())
  await h.controller.apply()
  await new Promise((r) => setTimeout(r, 45))
  assert.equal(posts.length, 0, '窗口内显示时不应推送到桌面 helper')

  h.runtime.settings.displayScope = 'desktop'
  await h.controller.apply()
  await waitFor(() => posts.length >= 1)
  const first = posts[0]
  assert.equal(first.url, 'http://127.0.0.1:48123/desktop/state')
  assert.equal(first.method, 'POST')
  assert.equal(first.headers['Content-Type'], 'application/json')
  assert.equal(first.hasSignal, true)
  assert.deepEqual(first.body.state, snapshot)
  assert.deepEqual(first.body.config.settings, h.runtime.settings)
  assert.equal(h.state.alive, true)

  snapshot = { ...snapshot, seq: 2, period: 'work', topUpSeq: 9 }
  await waitFor(() => posts.some((p) => p.body.state.seq === 2 && p.body.state.topUpSeq === 9))

  h.runtime.settings.displayScope = 'window'
  await h.controller.apply()
  assert.equal(h.state.alive, false)
  await new Promise((r) => setTimeout(r, 35))
  const stoppedCount = posts.length
  await new Promise((r) => setTimeout(r, 55))
  assert.equal(posts.length, stoppedCount, '切回窗口后不能再收到旧桌宠周期推送')

  h.runtime.settings.displayScope = 'desktop'
  await h.controller.apply()
  await waitFor(() => posts.length > stoppedCount)
  const resumedCount = posts.length
  await h.controller.apply(false)
  assert.equal(h.state.alive, false)
  await new Promise((r) => setTimeout(r, 65))
  assert.equal(posts.length, resumedCount, '总开关关闭后停止推送')
})

test('显示控制器：关闭与销毁后不会自动重试，销毁后的调用明确失败', async (t) => {
  const h = harness({ displayScope: 'desktop', autoRetryMs: 15, start: async () => ({ ok: false, error: 'still unavailable' }) })
  t.after(() => h.controller.dispose())
  await h.controller.apply()
  await h.controller.apply(false)
  assert.equal(h.state.alive, false)
  const stoppedCalls = h.state.calls.length
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(h.state.calls.length, stoppedCalls, '关闭后不应有自动重试')
  assert.equal(h.runtime.settings.enabled, false)

  h.controller.dispose()
  const result = await h.controller.apply(true)
  assert.equal(result.ok, false)
  assert.deepEqual(result.desktop, { running: false })
  assert.equal(h.state.starts, 1)
})

test('显示控制器：卸载会停止桌面 helper，在途启动完成后也会立即退出', async () => {
  const h = harness({ displayScope: 'desktop', autoRetryMs: 15 })
  await h.controller.apply()
  assert.equal(h.state.alive, true)
  h.controller.dispose()
  await waitFor(() => !h.state.alive)
  assert.deepEqual(h.state.calls, ['start', 'stop'])
  await new Promise((r) => setTimeout(r, 45))
  assert.deepEqual(h.state.calls, ['start', 'stop'], '卸载后旧实例不得自动重试')

  const gate = deferred()
  const pending = harness({
    displayScope: 'desktop',
    start: async () => { await gate.promise; return { ok: true } },
  })
  const starting = pending.controller.apply()
  while (pending.state.starts === 0) await new Promise((r) => setImmediate(r))
  pending.controller.dispose()
  gate.resolve()
  const result = await starting
  assert.equal(result.ok, false)
  await waitFor(() => !pending.state.alive)
  assert.deepEqual(pending.state.calls, ['start', 'stop', 'stop'])
  assert.equal(pending.state.alive, false, '在途启动晚完成时也必须被 dispose 停掉')
})
