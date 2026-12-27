import test from 'node:test'
import assert from 'node:assert/strict'

import { createRuntime } from '../assets/src/anim/runtime.js'
import { createState } from '../assets/src/io/state.js'

const BALANCE = Object.freeze({ ok: true, stale: false, low: false, recharge: 42.5, currency: 'CNY', fetchedAt: 1 })
const noop = () => {}
const flush = () => new Promise((resolve) => setImmediate(resolve))

function runtimeDeps(extra = {}) {
  return {
    player: { play: noop },
    log: noop,
    getDialogues: () => ({ interact: ['普通点击'], idle: ['普通闲时'], idleChatter: ['闲时聊天'] }),
    getTypography: () => ({ tiers: true }),
    getRechargePinConfig: () => ({ chance: 0, prompt: '' }),
    getTurnEndMessage: () => '本轮 &任务消耗金额& 元',
    ensureAudio: noop,
    showRechargePin: () => true,
    showDialog: noop,
    showNotice: noop,
    playSound: noop,
    idleChatterMs: 0,
    ...extra,
  }
}

test('显示范围生命周期：隐藏的 runtime 不启动闲时计时器、不消费事件，重新显示后才恢复计时器', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const calls = { plays: [], notices: [] }
  const runtime = createRuntime(runtimeDeps({
    active: false,
    idleChatterMs: 1000,
    idleChatterChance: 1,
    player: { play: (clip) => calls.plays.push(clip) },
    showNotice: (spec, event) => calls.notices.push(event),
  }))
  t.after(() => runtime.dispose())

  t.mock.timers.tick(10000)
  assert.deepEqual(calls, { plays: [], notices: [] }, '构造时处于隐藏范围，不能启动动画或闲时定时器')
  assert.deepEqual(runtime.idleChatterDue(), [])
  assert.deepEqual(runtime.click(), [])
  assert.deepEqual(runtime.fire('turn-complete'), [])
  assert.deepEqual(calls, { plays: [], notices: [] })

  runtime.setActive(true)
  assert.equal(runtime.isActive(), true)
  t.mock.timers.tick(1000)
  assert.ok(calls.plays.length > 0, '恢复显示后闲时计时器应重新工作')
  assert.ok(calls.notices.length > 0)

  const plays = calls.plays.length
  const notices = calls.notices.length
  runtime.setActive(false)
  assert.equal(runtime.isActive(), false)
  t.mock.timers.tick(10000)
  assert.equal(calls.plays.length, plays)
  assert.equal(calls.notices.length, notices, '隐藏后旧闲时 interval 必须停止')
})

test('显示范围生命周期：隐藏时丢弃排队事件，恢复后不重放旧完成通知', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const notices = []
  const runtime = createRuntime(runtimeDeps({ showNotice: (spec) => notices.push(spec.text) }))
  t.after(() => runtime.dispose())
  runtime.setSnapshot({ balance: BALANCE, period: 'peak', spend: { turnAmount: 0 } })

  runtime.fire('turn-complete', { seq: 1, turn: 1, amount: 0.11 })
  runtime.fire('turn-complete', { seq: 2, turn: 2, amount: 0.22 })
  assert.deepEqual(notices, ['本轮 ¥0.11 元'])
  assert.equal(runtime.getState().queue.length, 1, '第二条完成通知正在排队')

  runtime.setActive(false)
  assert.equal(runtime.getState().queue.length, 0, '隐藏时丢弃旧队列，切回窗口不能再次弹出旧完成通知')
  runtime.fire('turn-complete', { seq: 3, turn: 3, amount: 0.33 })
  assert.deepEqual(notices, ['本轮 ¥0.11 元'])

  runtime.setActive(true)
  assert.deepEqual(notices, ['本轮 ¥0.11 元'], '重新显示本身不重放隐藏前的内容')
  assert.equal(runtime.getState().active, null, '隐藏时清掉因 player.stop 而永远不会收到结束事件的旧 overlay')
  runtime.fire('turn-complete', { seq: 4, turn: 4, amount: 0.33 })
  assert.deepEqual(notices, ['本轮 ¥0.11 元', '本轮 ¥0.33 元'], '重新显示后新事件可正常展示，不被旧 overlay 卡死')
  runtime.setActive(false)
  t.mock.timers.tick(30000)
  assert.deepEqual(notices, ['本轮 ¥0.11 元', '本轮 ¥0.33 元'], '再次隐藏后没有延时补发')
})

test('显示范围生命周期：隐藏前发出的配音稍后完成，不能延长或重新打开已收起的气泡', async () => {
  let resolveVoice
  let dialogs = 0
  let extended = 0
  const runtime = createRuntime(runtimeDeps({
    showDialog: () => { dialogs++ },
    playVoice: () => new Promise((resolve) => { resolveVoice = resolve }),
    extendBubble: (ms) => { extended += ms },
  }))
  runtime.setSnapshot({ balance: BALANCE, period: 'valley', spend: null, work: { mode: 'idle' } })
  runtime.click()
  assert.equal(dialogs, 1)

  runtime.setActive(false)
  resolveVoice(8000)
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(extended, 0, '旧配音的寿命回调在隐藏后无效')

  runtime.setActive(true)
  await Promise.resolve()
  assert.equal(extended, 0, '重新显示也不能让隐藏前的配音续上旧气泡')
  runtime.dispose()
})

function stateHarness(extra = {}) {
  const calls = { snapshot: [], conditions: [], fire: [] }
  const runtime = {
    setSnapshot: (s) => calls.snapshot.push(s),
    setConditions: (s) => calls.conditions.push(s),
    fire: (...args) => calls.fire.push(args),
  }
  const settings = extra.settings || {}
  const stateApi = createState({
    runtime, settings, active: true,
    refreshBubble: noop, scheduleStartup: noop, saveSettings: noop,
    layout: noop, repositionForAnchor: noop, resolveFlip: noop, applyOpacity: noop, applyPlate: noop,
    isBubbleShown: () => false, getPendingInteractions: () => null, showApproval: noop,
    ...extra,
  })
  return { stateApi, calls, settings }
}

const baseState = {
  balance: { low: false, ok: true }, work: { mode: 'idle' },
  tools: { ok: 0, fail: 0 }, errors: { count: 0 }, topUpSeq: 0,
  periodSeq: 0, period: 'peak', turnEnd: { seq: 0 }, turnEnds: [], spend: { turnAmount: 0 },
}

test('显示范围生命周期：隐藏的 state 停掉轮询并丢弃在途响应，重新显示先取新基线再接收事件', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const pending = []
  let fetches = 0
  globalThis.fetch = (url) => {
    fetches++
    assert.match(String(url), /\/state$/)
    return new Promise((resolve) => {
      pending.push((state) => resolve({ ok: true, json: async () => state }))
    })
  }
  const { stateApi, calls } = stateHarness()
  t.after(() => stateApi.dispose())

  stateApi.startPolling()
  assert.equal(fetches, 1, '初始可见时立即取一次状态')
  const hiddenResponse = pending[0]
  stateApi.setActive(false)
  hiddenResponse({
    ...baseState, turnEnds: [{ seq: 7, kind: 'completed', turn: 7, amount: 1.23 }],
    spend: { turnAmount: 1.23 }, work: { mode: 'outputting' },
  })
  await flush()
  assert.deepEqual(calls.snapshot, [], '隐藏前发出、隐藏后才返回的状态必须被丢弃')
  assert.deepEqual(calls.fire, [])
  t.mock.timers.tick(30000)
  assert.equal(fetches, 1, '隐藏后不再轮询，不给隐藏实例累计事件')

  stateApi.applyState({ ...baseState, work: { mode: 'outputting' } })
  assert.deepEqual(calls.conditions, [], '隐藏期间直接送入的状态也被忽略')

  stateApi.setActive(true)
  assert.equal(fetches, 2, '重新显示立即取最新状态')
  pending[1]({
    ...baseState, turnEnds: [{ seq: 8, kind: 'completed', turn: 8, amount: 0.44 }],
    turnEnd: { seq: 8, kind: 'completed', turn: 8, amount: 0.44 }, work: { mode: 'outputting' },
  })
  await flush()
  assert.equal(calls.snapshot.length, 1)
  assert.deepEqual(calls.conditions.at(-1), { low: false, work: 'outputting' })
  assert.deepEqual(calls.fire, [], '重新显示的首个快照只建立基线，不补发隐藏期间的完成通知')

  stateApi.applyState({ ...baseState, turnEnds: [{ seq: 9, kind: 'completed', turn: 9, amount: 0.55 }], turnEnd: { seq: 9, kind: 'completed', turn: 9, amount: 0.55 } })
  assert.equal(calls.fire.length, 1)
  assert.equal(calls.fire[0][0], 'turn-complete')
  assert.equal(calls.fire[0][1].amount, 0.55)
})

test('显示范围生命周期：读取宿主配置只更新本地缓存，不在启动/回包时把整包设置 PUT 覆盖宿主', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const saved = []
  const { stateApi, settings } = stateHarness({ saveSettings: (...args) => saved.push(args), settings: { enabled: false, displayScope: 'desktop' } })
  t.after(() => stateApi.dispose())
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ settings: {
    ...settings, enabled: true, displayScope: 'desktop', bubbleFontSize: 73, idleChatterMinutes: 15,
  } }) })
  stateApi.loadHostConfig()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(settings.enabled, true)
  assert.equal(settings.displayScope, 'desktop')
  assert.equal(settings.bubbleFontSize, 73)
  assert.equal(settings.hostLoaded, true)
  assert.deepEqual(saved, [[true, true]], '只能 saveSettings(true, true)，否则会再次排整包 PUT')
})

test('桌面配置热更新：持续重读宿主配置，修改概率与提示语无需重启副窗即可生效', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const settings = { enabled: true, displayScope: 'desktop', rechargePinChance: 0.2, rechargePinPrompt: '旧提示' }
  let configReads = 0
  let applied = 0
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/config')) {
      configReads++
      return { ok: true, json: async () => ({ settings: {
        ...settings, rechargePinChance: 1, rechargePinPrompt: '新提示',
      } }) }
    }
    assert.match(String(url), /\/state$/)
    return { ok: true, json: async () => baseState }
  }
  const { stateApi } = stateHarness({
    settings, watchHostConfig: true, applyEnabled: () => { applied++ },
  })
  t.after(() => stateApi.dispose())
  stateApi.startPolling()
  assert.equal(configReads, 0, '启动后的首次读取由 boot 发起，不重复抢跑')
  t.mock.timers.tick(1200)
  for (let i = 0; i < 8; i++) await Promise.resolve()
  assert.equal(configReads, 1)
  assert.equal(settings.rechargePinChance, 1, '桌面端应看到刚保存的 100% 概率')
  assert.equal(settings.rechargePinPrompt, '新提示')
  assert.ok(applied >= 1, '读取后要重新应用显示设置，让渲染读取新值')

  stateApi.setActive(false)
  t.mock.timers.tick(10000)
  await flush()
  assert.equal(configReads, 1, '隐藏后停止配置轮询')
})
