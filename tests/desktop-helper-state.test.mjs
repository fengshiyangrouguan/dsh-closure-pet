import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createPresenceController } from '../lib/presence.js'
import { SETTINGS_DEFAULTS } from '../assets/src/shared/protocol.js'

const testsDir = path.dirname(fileURLToPath(import.meta.url))
const home = await fs.mkdtemp(path.join(testsDir, '.tmp-helper-'))
// must be set before loading paths.cjs: helper 配置与状态文件都指向这个测试目录。
process.env.DSH_HOME = home
const require = createRequire(import.meta.url)
const C = require('../runtime/electron-helper/paths.cjs')
const { startServer } = require('../runtime/electron-helper/server.cjs')

let server
const port = await new Promise((resolve, reject) => {
  server = startServer({
    onReady(error, actual) {
      if (error) reject(error)
      else resolve(actual)
    },
  })
})
const base = 'http://127.0.0.1:' + port
after(async () => {
  await new Promise((resolve) => server.close(resolve))
  await fs.rm(home, { recursive: true, force: true })
})

async function request(pathname, init) {
  const response = await fetch(base + pathname, init)
  const text = await response.text()
  let body = null
  try { body = JSON.parse(text) } catch (err) { body = text }
  return { status: response.status, headers: response.headers, body }
}

test('桌面 helper 配置：旧双开关只读归一化为唯一范围，新配置的桌面选择被保留', async () => {
  const configFile = path.join(home, '.dshcl.json')
  const readConfig = async (settings) => {
    await fs.writeFile(configFile, JSON.stringify({ version: 1, settings, spend: {} }), 'utf8')
    return (await request('/dsh-closure/config')).body.settings
  }
  let s = await readConfig({ enabled: true, desktopWindow: false, bubbleFontSize: 78 })
  assert.equal(s.enabled, true)
  assert.equal(s.displayScope, 'window')
  assert.equal('desktopWindow' in s, false)
  assert.equal(s.bubbleFontSize, 78)

  s = await readConfig({ enabled: false, desktopWindow: true, bubbleFontSize: 78 })
  assert.equal(s.enabled, true, '旧桌面副窗曾开启则升级后保留总开关')
  assert.equal(s.displayScope, 'window', '升级默认范围是 DSH 窗口内')
  assert.equal('desktopWindow' in s, false)

  s = await readConfig({ enabled: false, desktopWindow: true, displayScope: 'desktop' })
  assert.equal(s.enabled, false)
  assert.equal(s.displayScope, 'desktop')
  assert.equal('desktopWindow' in s, false)

  s = await readConfig({ enabled: true, displayScope: 'desktop', bubbleFontSize: 63 })
  assert.equal(s.enabled, true)
  assert.equal(s.displayScope, 'desktop')
  assert.equal(s.bubbleFontSize, 63)
})

test('桌面 helper 配置：桌面渲染层不可修改总开关/范围，但可保存其他外观字段', async () => {
  const configFile = path.join(home, '.dshcl.json')
  await fs.writeFile(configFile, JSON.stringify({
    version: 1, settings: { enabled: true, displayScope: 'desktop', bubbleFontSize: 70, desktopWindow: true }, spend: {},
  }), 'utf8')
  const result = await request('/dsh-closure/config', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: { enabled: false, displayScope: 'window', desktopWindow: false, bubbleFontSize: 52, rechargePinPrompt: '测试' } }),
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.settings.bubbleFontSize, 52)
  assert.equal(result.body.settings.rechargePinPrompt, '测试')
  const after = await request('/dsh-closure/config')
  assert.equal(after.body.settings.enabled, true, '桌面渲染层不能关闭宿主管辖的总开关')
  assert.equal(after.body.settings.displayScope, 'desktop', '桌面渲染层不能切走显示范围')
  assert.equal(after.body.settings.bubbleFontSize, 52)
  assert.equal('desktopWindow' in after.body.settings, false)
})

test('桌面 helper 状态中继：接收宿主实时快照并原样提供给桌面渲染层读取，过期后回退空闲态', async () => {
  let initial = await request('/dsh-closure/state')
  assert.equal(initial.status, 200)
  assert.equal(initial.body.period, 'offline')
  assert.equal(initial.body.seq, 0)

  let bad = await request('/desktop/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[]' })
  assert.equal(bad.status, 400)
  bad = await request('/desktop/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })
  assert.equal(bad.status, 400)
  assert.equal((await request('/desktop/state')).status, 405)

  const realNow = Date.now
  let now = 1_000_000
  Date.now = () => now
  try {
    const live = {
      seq: 51, schemaVersion: 1, ts: now, period: 'valley', periodSeq: 12,
      balance: { ok: true, total: 66.5, currency: 'CNY' }, spend: { today: 4.2 },
      turnEnd: { seq: 9 }, topUpSeq: 3, agentRunning: true, pendingApprovals: [], config: { lowThreshold: 10 },
    }
    const posted = await request('/desktop/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(live),
    })
    assert.equal(posted.status, 200)
    assert.deepEqual(posted.body, { ok: true })
    let state = await request('/dsh-closure/state')
    assert.deepEqual(state.body, live, '桌面桌宠读到的必须是宿主同一份实时状态')

    now += 5000
    state = await request('/dsh-closure/state')
    assert.deepEqual(state.body, live, 'TTL 边界内仍使用宿主快照')

    now += 1
    state = await request('/dsh-closure/state')
    assert.equal(state.body.period, 'offline', '宿主不再推送后过期，桌面桌宠回退空闲态')
    assert.equal(state.body.seq, 0)
    assert.equal(state.body.balance.ok, false)

    const next = { ...live, seq: 52, period: 'work', periodSeq: 13, turnEnd: { seq: 10 }, topUpSeq: 4 }
    await request('/desktop/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) })
    state = await request('/dsh-closure/state')
    assert.deepEqual(state.body, next, '新快照立即刷新并恢复实时状态')
  } finally {
    Date.now = realNow
  }
})

test('桌面配置中继：渲染层修改先进入等待队列，下一次宿主快照才提交并广播最终配置', async () => {
  const configPath = '/dsh-closure/config'
  const update = (settings) => request('/desktop/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: { seq: 5, period: 'idle' }, config: { version: 1, revision: 20, settings, spend: {} } }),
  })
  const host = {
    enabled: true, displayScope: 'desktop', opacity: 0.92, bubbleFontSize: 75,
    rechargePinChance: 0.08, rechargePinPrompt: '宿主旧提示', bubbleTiers: true,
  }
  const first = await update(host)
  assert.equal(first.body.ok, true)
  let current = await request(configPath)
  assert.equal(current.body.revision, 20)
  assert.equal(current.body.settings.opacity, 0.92)

  let edited = await request(configPath, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: {
      enabled: false, displayScope: 'window', opacity: 0.43, rechargePinChance: 0.38, rechargePinPrompt: '桌面新提示',
    } }),
  })
  assert.equal(edited.body.pending, true)
  assert.equal(edited.body.revision, 21)
  assert.equal(edited.body.settings.enabled, true, '桌面层不能通过配置差异关闭总开关')
  assert.equal(edited.body.settings.displayScope, 'desktop', '桌面层不能通过配置差异抢走显示范围')
  current = await request(configPath)
  assert.equal(current.body.settings.opacity, 0.43, '等待宿主确认期间，桌面端自己的预览立即可见')
  assert.equal(current.body.settings.rechargePinPrompt, '桌面新提示')

  // 宿主仍以为旧配置生效：不能拿旧快照盖回去，必须把桌面的差异取回。
  const relay = await update(host)
  assert.equal(relay.body.configOps.length, 1)
  assert.equal(relay.body.configOps[0].revision, 21)
  assert.deepEqual(relay.body.configOps[0].patch, {
    opacity: 0.43, rechargePinChance: 0.38, rechargePinPrompt: '桌面新提示',
  })
  assert.equal(relay.body.configOps[0].patch.enabled, undefined)
  assert.equal(relay.body.configOps[0].patch.displayScope, undefined)

  // 模拟宿主串行应用差异、落盘后，用新版本号回推完整配置。
  const merged = { ...host, ...relay.body.configOps[0].patch }
  const confirmed = await request('/desktop/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: { seq: 6, period: 'idle' }, config: { version: 1, revision: 22, settings: merged, spend: {} } }),
  })
  assert.equal(confirmed.body.configOps, undefined)
  current = await request(configPath)
  assert.equal(current.body.revision, 22)
  assert.deepEqual(current.body.settings, {
    enabled: true, displayScope: 'desktop', opacity: 0.43, bubbleFontSize: 75,
    rechargePinChance: 0.38, rechargePinPrompt: '桌面新提示', bubbleTiers: true,
  })

  // 一次宿主往返期间的连续两次修改都保留，不能只留下最后一次。
  await request(configPath, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { opacity: 0.66 } }) })
  await request(configPath, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { bubbleTiers: false, bubbleFontSize: 64 } }) })
  const batched = await update(merged)
  assert.deepEqual(batched.body.configOps.map((op) => op.patch), [{ opacity: 0.66 }, { bubbleTiers: false, bubbleFontSize: 64 }])
})

test('双端配置闭环：窗口设置推给桌面，桌面修改由宿主合并落盘后回传两端', async (t) => {
  const runtime = {
    settings: {
      ...SETTINGS_DEFAULTS, enabled: true, displayScope: 'desktop', bubbleFontSize: 75,
      bubbleTiers: true, opacity: 0.96, rechargePinPrompt: '宿主旧提示',
    },
    spend: {},
    configRevision: 100,
  }
  let bumps = 0
  let writes = 0
  let stopped = false
  const store = {
    runtime,
    bump() { bumps++ },
    async writeConfigNow() { writes++; return true },
  }
  const desktop = {
    helperAlive: () => true,
    readState: () => ({ port }),
    start: async () => ({ ok: true }),
    stop: async () => { stopped = true; return { ok: true } },
    status: () => ({ ok: true, alive: true }),
  }
  const presence = createPresenceController({
    store, desktop, relayMs: 35, autoRetryMs: 0,
    buildState: () => ({ seq: 1, period: 'idle', balance: { ok: false } }),
    fetch: (...args) => fetch(...args),
  })
  t.after(() => presence.dispose())
  const waitFor = async (predicate, message) => {
    const until = Date.now() + 2000
    while (Date.now() < until) {
      if (await predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
    assert.fail(message)
  }
  const getConfig = async () => (await request('/dsh-closure/config')).body

  const started = await presence.apply()
  assert.equal(started.ok, true)
  await waitFor(async () => (await getConfig()).revision === 100, '宿主应把窗口里的完整设置推送给桌面 helper')
  let pushed = await getConfig()
  assert.equal(pushed.settings.bubbleFontSize, 75)
  assert.equal(pushed.settings.opacity, 0.96)
  assert.equal(pushed.settings.rechargePinPrompt, '宿主旧提示')

  // 每 35ms 的持续推送不能把桌面刚改的值冲回旧快照，也不能重复堆积差异。
  let edited = await request('/dsh-closure/config', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: {
      enabled: false, displayScope: 'window', opacity: 0.43, rechargePinPrompt: '桌面新提示', bubbleTiers: false,
    } }),
  })
  assert.equal(edited.body.pending, true)
  await waitFor(() => runtime.settings.opacity === 0.43 && runtime.settings.bubbleTiers === false, '桌面修改应经下一步宿主中继应用到窗口端设置')
  assert.equal(runtime.settings.enabled, true)
  assert.equal(runtime.settings.displayScope, 'desktop')
  assert.equal(runtime.settings.rechargePinPrompt, '桌面新提示')
  assert.equal(writes, 1, '合并后的桌面差异必须落盘一次')
  assert.ok(bumps >= 1, '窗口端要收到变更通知以刷新设置控件')
  await waitFor(async () => (await getConfig()).revision === runtime.configRevision, '宿主确认版本应最终回传桌面')
  assert.ok(runtime.configRevision >= 102)

  // 反方向：窗口 → 桌面，沿用同一份宿主配置，不能回退桌面刚刚保存的字段。
  runtime.settings.bubbleFontSize = 64
  runtime.settings.opacity = 0.51
  const before = runtime.configRevision
  store.bump()
  await presence.apply()
  await waitFor(async () => (await getConfig()).settings.bubbleFontSize === 64, '窗口端做的调整应自动同步给桌面')
  pushed = await getConfig()
  assert.equal(pushed.revision, before)
  assert.equal(pushed.settings.bubbleFontSize, 64)
  assert.equal(pushed.settings.opacity, 0.51)
  assert.equal(pushed.settings.bubbleTiers, false)
  assert.equal(pushed.settings.rechargePinPrompt, '桌面新提示')
  assert.equal(stopped, false, '仅保存设置不能重启桌面实例')
})
