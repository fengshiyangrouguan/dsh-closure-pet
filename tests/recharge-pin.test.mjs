import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SETTINGS_DEFAULTS, RECHARGE_PIN_PROMPT_DEFAULT, RECHARGE_PIN_PROMPT_MAX,
  normalizeBubbleFontSize, normalizeRechargePinPrompt, normalizeSettings, normalizeTurnEndMessage,
  hasRechargeBalance, rollRechargePin, BUBBLE_FONT_SIZE_PRESETS, TURN_END_AMOUNT_TOKEN,
  TURN_END_MESSAGE_DEFAULT, TURN_END_MESSAGE_MAX, formatTurnEndMessage,
  APPROVAL_PROMPT_DEFAULT, APPROVAL_PROMPT_MAX, normalizeApprovalPrompt,
} from '../assets/src/shared/protocol.js'
import { InteractNotice, TurnCompleteNotice } from '../assets/src/anim/notices.js'
import { createRuntime } from '../assets/src/anim/runtime.js'
import { createState } from '../assets/src/io/state.js'

const BALANCE = Object.freeze({
  ok: true, stale: false, low: false,
  recharge: 42.5, bonus: 100, total: 142.5, currency: 'CNY', fetchedAt: 1,
})

test('协议默认值：仅字号上限、5% 彩蛋概率、默认提示语与本轮结束文案', () => {
  assert.equal('bubbleWidth' in SETTINGS_DEFAULTS, false)
  assert.equal('bubbleHeight' in SETTINGS_DEFAULTS, false)
  assert.equal(SETTINGS_DEFAULTS.bubbleFontSize, 100)
  assert.equal(SETTINGS_DEFAULTS.rechargePinChance, 0.05)
  assert.equal(SETTINGS_DEFAULTS.rechargePinPrompt, RECHARGE_PIN_PROMPT_DEFAULT)
  assert.equal('bubbleScale' in SETTINGS_DEFAULTS, false)
  assert.equal(SETTINGS_DEFAULTS.turnEndMessage, TURN_END_MESSAGE_DEFAULT)
  assert.equal(SETTINGS_DEFAULTS.approvalPrompt, APPROVAL_PROMPT_DEFAULT)
  assert.equal(APPROVAL_PROMPT_DEFAULT, '博士！有文件需要您签字确认一下哦')
  assert.equal(TURN_END_MESSAGE_DEFAULT, '博士！工作完成了！一共消费&任务消耗金额&，欢迎下次光临哦~')
  assert.deepEqual(BUBBLE_FONT_SIZE_PRESETS.map((p) => [p.label, p.value]), [['小', 50], ['中', 75], ['大', 100]])
})

test('气泡字号：50–100 归一化、支持任意整数百分比；旧的宽度/高度字段被彻底移除', () => {
  assert.equal(normalizeSettings({ bubbleFontSize: 10 }).bubbleFontSize, 50)
  assert.equal(normalizeSettings({ bubbleFontSize: 999 }).bubbleFontSize, 100)
  assert.equal(normalizeSettings({ bubbleFontSize: 63 }).bubbleFontSize, 63)
  assert.equal(normalizeSettings({ bubbleFontSize: 'abc' }).bubbleFontSize, 100)
  assert.equal(normalizeSettings({ bubbleFontSize: null }).bubbleFontSize, 100)
  assert.equal(normalizeBubbleFontSize(73.6, 100), 74)
  assert.equal(normalizeBubbleFontSize(undefined, 88), 88)
  const stripped = normalizeSettings({ bubbleWidth: 63, bubbleHeight: 91, bubbleFontSize: 74 })
  assert.equal('bubbleWidth' in stripped, false)
  assert.equal('bubbleHeight' in stripped, false)
  assert.equal(stripped.bubbleFontSize, 74)
  const base = normalizeSettings({ bubbleWidth: 61, bubbleHeight: 62, bubbleFontSize: 63 })
  assert.equal('bubbleWidth' in base, false)
  assert.equal('bubbleHeight' in base, false)
  assert.equal(normalizeSettings({ bubbleHeight: 80 }, base).bubbleFontSize, 63)
  assert.equal(normalizeSettings({}, base).bubbleFontSize, 63)
})

test('旧版 bubbleScale 迁移到字号：按 100% 上限收敛，显式字号优先；旧宽高被忽略', () => {
  const migrated = normalizeSettings({ bubbleScale: 80 })
  assert.equal(migrated.bubbleFontSize, 80)
  assert.equal('bubbleWidth' in migrated, false)
  assert.equal('bubbleHeight' in migrated, false)
  assert.equal('bubbleScale' in migrated, false)
  for (const old of [150, 200]) {
    assert.equal(normalizeSettings({ bubbleScale: old }).bubbleFontSize, 100)
  }
  assert.equal(normalizeSettings({ bubbleScale: 20 }).bubbleFontSize, 50)
  const preferred = normalizeSettings({ bubbleScale: 150, bubbleWidth: 64, bubbleHeight: 73, bubbleFontSize: 81 })
  assert.equal(preferred.bubbleFontSize, 81)
  assert.equal('bubbleWidth' in preferred, false)
  assert.equal('bubbleHeight' in preferred, false)
})

test('本轮结束提示语：默认原文、&任务消耗金额& 占位符替换、自定义/留空/限长', () => {
  assert.equal(formatTurnEndMessage(undefined, 0.123), '博士！工作完成了！一共消费¥0.12，欢迎下次光临哦~')
  assert.equal(formatTurnEndMessage(TURN_END_MESSAGE_DEFAULT, 0), '博士！工作完成了！一共消费¥0.00，欢迎下次光临哦~')
  assert.equal(formatTurnEndMessage('本轮共 &任务消耗金额&，再来一次 &任务消耗金额&！', 1.236), '本轮共 ¥1.24，再来一次 ¥1.24！')
  assert.equal(formatTurnEndMessage('没有占位符的自定义句子', 12), '没有占位符的自定义句子')
  assert.equal(formatTurnEndMessage('  前后空白  ', 0.5), '前后空白')
  assert.equal(formatTurnEndMessage('', 0.5), '')
  assert.equal(formatTurnEndMessage('   ', 0.5), '')
  assert.equal(normalizeSettings({ turnEndMessage: '' }).turnEndMessage, '', '留空允许用于关闭该气泡')
  assert.equal(normalizeTurnEndMessage('x'.repeat(500)).length, TURN_END_MESSAGE_MAX)
  assert.equal(normalizeTurnEndMessage(123), TURN_END_MESSAGE_DEFAULT)
  assert.equal(normalizeSettings({ turnEndMessage: '  自定义结束语  ' }).turnEndMessage, '自定义结束语')
})

test('概率与提示语归一化：0–1、去首尾空白、限长、允许留空', () => {
  assert.equal(normalizeSettings({ rechargePinChance: -1 }).rechargePinChance, 0)
  assert.equal(normalizeSettings({ rechargePinChance: 2 }).rechargePinChance, 1)
  assert.equal(normalizeSettings({ rechargePinChance: 0.37 }).rechargePinChance, 0.37)
  assert.equal(normalizeSettings({ rechargePinChance: 'abc' }).rechargePinChance, 0.05)
  assert.equal(normalizeRechargePinPrompt('  新提示\r\n第二行  '), '新提示\n第二行')
  assert.equal(normalizeRechargePinPrompt(''), '')
  assert.equal(normalizeRechargePinPrompt('x'.repeat(500)).length, RECHARGE_PIN_PROMPT_MAX)
  assert.equal(normalizeSettings({ rechargePinPrompt: '' }).rechargePinPrompt, '')
  assert.equal(normalizeSettings({ rechargePinPrompt: 123 }).rechargePinPrompt, RECHARGE_PIN_PROMPT_DEFAULT)
  assert.equal(normalizeSettings({ rechargePinPrompt: '  自定义提示  ' }).rechargePinPrompt, '自定义提示')
  assert.equal(normalizeRechargePinPrompt(undefined), RECHARGE_PIN_PROMPT_DEFAULT)
})

test('审核提示语：默认原文、去首尾空白、多行保留、限长，留空回退默认', () => {
  assert.equal(normalizeApprovalPrompt(undefined), APPROVAL_PROMPT_DEFAULT)
  assert.equal(normalizeApprovalPrompt('  请确认这份文件  '), '请确认这份文件')
  assert.equal(normalizeApprovalPrompt('第一行\r\n第二行'), '第一行\n第二行')
  assert.equal(normalizeApprovalPrompt('   '), APPROVAL_PROMPT_DEFAULT)
  assert.equal(normalizeApprovalPrompt(123), APPROVAL_PROMPT_DEFAULT)
  assert.equal(normalizeApprovalPrompt('字'.repeat(APPROVAL_PROMPT_MAX + 20)).length, APPROVAL_PROMPT_MAX)
  assert.equal(normalizeSettings({ approvalPrompt: '  修改后的审核提示  ' }).approvalPrompt, '修改后的审核提示')
  assert.equal(normalizeSettings({ approvalPrompt: '' }).approvalPrompt, APPROVAL_PROMPT_DEFAULT)
  const loaded = normalizeSettings({ turnEndMessage: '自定义结束语', approvalPrompt: '自定义审核提示' })
  assert.equal(normalizeSettings({ approvalPrompt: undefined }, loaded).approvalPrompt, '自定义审核提示', '不相关设置变更不应覆盖已有审核提示')
})

test('充值余额判定：必须是 ok 且带 recharge 的余额，total / bonus 不算数', () => {
  assert.equal(hasRechargeBalance(BALANCE), true)
  assert.equal(hasRechargeBalance({ ...BALANCE, recharge: 0 }), true)
  assert.equal(hasRechargeBalance({ ...BALANCE, recharge: null }), false)
  assert.equal(hasRechargeBalance({ ...BALANCE, recharge: undefined }), false)
  assert.equal(hasRechargeBalance({ ...BALANCE, recharge: 'abc' }), false)
  assert.equal(hasRechargeBalance({ ...BALANCE, ok: false }), false)
  assert.equal(hasRechargeBalance({ total: 10, bonus: 5 }), false)
  assert.equal(hasRechargeBalance(null), false)
})

test('概率判定：0 永不触发、1 必触发、中间值严格按 random < chance；无余额永不触发', () => {
  assert.equal(rollRechargePin(0, BALANCE, () => 0), false)
  assert.equal(rollRechargePin(-1, BALANCE, () => 0), false)
  assert.equal(rollRechargePin(1, BALANCE, () => 0.999999), true)
  assert.equal(rollRechargePin(0.37, BALANCE, () => 0.369999), true)
  assert.equal(rollRechargePin(0.37, BALANCE, () => 0.37), false)
  assert.equal(rollRechargePin(1, { ...BALANCE, ok: false }, () => 0), false)
  assert.equal(rollRechargePin(1, { total: 12, bonus: 10 }, () => 0), false)
})

test('InteractNotice：命中时返回固定余额彩蛋；0% / 无余额 / 非 ok 回退正常点击台词', () => {
  const notice = new InteractNotice()
  const dialogues = { interact: ['普通点击一', '普通点击二'], interactIdle: ['闲时一'] }
  function ctx(patch = {}) {
    return {
      base: 'idle', dialogues, lastText: '', rechargePin: { chance: 1, prompt: '  博士看这里  ' },
      query: { current: () => ({ balance: BALANCE }) },
      ...patch,
    }
  }
  const hit = notice.build(ctx())
  assert.equal(hit.pinRecharge, true)
  assert.equal(hit.prompt, '博士看这里')
  assert.equal(hit.dialog, '博士看这里')
  assert.equal(hit.sound, 'click')
  assert.equal(hit.text, undefined)

  const empty = notice.build(ctx({ rechargePin: { chance: 1, prompt: '' } }))
  assert.equal(empty.pinRecharge, true)
  assert.equal(empty.prompt, '')

  const off = notice.build(ctx({ rechargePin: { chance: 0, prompt: '不会显示' } }))
  assert.equal(off.pinRecharge, undefined)
  assert.ok(off.dialog)
  const unavailable = notice.build(ctx({ rechargePin: { chance: 1, prompt: '不会显示' }, query: { current: () => ({ balance: { ...BALANCE, ok: false } }) } }))
  assert.equal(unavailable.pinRecharge, undefined)
  assert.ok(unavailable.dialog)
  const noConfig = notice.build(ctx({ rechargePin: null }))
  assert.equal(noConfig.pinRecharge, undefined)
  assert.ok(noConfig.dialog)
})

function makeRuntime(config, turnEndMessage) {
  const calls = { plays: [], pins: [], dialogs: [], notices: [], noticeEvents: [] }
  const deps = {
    player: { play: (clip, opts) => calls.plays.push([clip, opts]) },
    log: () => {},
    getDialogues: () => ({ interact: ['普通点击'], interactIdle: ['状态点击'] }),
    getTypography: () => ({ tiers: true }),
    getRechargePinConfig: () => config,
    getTurnEndMessage: () => turnEndMessage,
    showRechargePin: (spec) => { calls.pins.push(spec); return true },
    showDialog: (text) => calls.dialogs.push(text),
    showNotice: (spec, eventName) => { calls.notices.push(spec); calls.noticeEvents.push(eventName) },
    playSound: () => {},
  }
  const runtime = createRuntime(deps)
  return { runtime, calls }
}

test('Runtime 点击管线：彩蛋命中走固定余额分支，0% 走普通对话，未命中不误报', () => {
  const a = makeRuntime({ chance: 1, prompt: '自定义提示' })
  a.runtime.setSnapshot({ balance: BALANCE, period: 'valley', spend: null, work: { mode: 'idle' } })
  a.runtime.click()
  assert.equal(a.calls.pins.length, 1)
  assert.equal(a.calls.pins[0].pinRecharge, true)
  assert.equal(a.calls.pins[0].prompt, '自定义提示')
  assert.equal(a.calls.dialogs.length, 0)
  assert.equal(a.calls.notices.length, 0)
  a.runtime.dispose()

  const b = makeRuntime({ chance: 0, prompt: '不会显示' })
  b.runtime.setSnapshot({ balance: BALANCE, period: 'valley', spend: null, work: { mode: 'idle' } })
  b.runtime.click()
  assert.equal(b.calls.pins.length, 0)
  assert.equal(b.calls.dialogs.length, 1)
  assert.ok(['普通点击', '状态点击'].includes(b.calls.dialogs[0]))
  b.runtime.dispose()

  const c = makeRuntime({ chance: 1, prompt: '不会显示' })
  c.runtime.setSnapshot({ balance: { ...BALANCE, ok: false }, period: 'valley', spend: null, work: { mode: 'idle' } })
  c.runtime.click()
  assert.equal(c.calls.pins.length, 0)
  assert.equal(c.calls.dialogs.length, 1)
  assert.ok(['普通点击', '状态点击'].includes(c.calls.dialogs[0]))
  c.runtime.dispose()
})

test('TurnCompleteNotice：使用实时设置文案并替换成本轮 task 消耗；留空不产生通知', () => {
  const notice = new TurnCompleteNotice()
  assert.equal(notice.build({ spend: { turnAmount: 0.128 }, turnEndMessage: undefined }).text, '博士！工作完成了！一共消费¥0.13，欢迎下次光临哦~')
  assert.equal(notice.build({ spend: { turnAmount: 3 }, turnEndMessage: '  完成啦！本轮 &任务消耗金额&  ' }).text, '完成啦！本轮 ¥3.00')
  assert.equal(notice.build({ spend: { turnAmount: 2 }, turnEndMessage: '这次没有占位符' }).text, '这次没有占位符')
  assert.equal(notice.build({ spend: { turnAmount: 2 }, turnEndMessage: '' }), null)
  assert.equal(notice.build({ spend: null, turnEndMessage: '&任务消耗金额&' }).text, '¥0.00')
})

test('Runtime：turn-complete 事件播放动画并提交替换后的完成提示', () => {
  const r = makeRuntime({ chance: 0, prompt: '' }, '博士，本轮共消耗&任务消耗金额&，辛苦啦！')
  r.runtime.setSnapshot({ balance: BALANCE, period: 'peak', spend: { turnAmount: 0.456 }, work: { mode: 'outputting' } })
  r.runtime.fire('turn-complete')
  assert.ok(r.calls.plays.some(([clip]) => clip === 'Happy'))
  assert.equal(r.calls.notices.length, 1)
  assert.equal(r.calls.notices[0].text, '博士，本轮共消耗¥0.46，辛苦啦！')
  assert.equal(r.calls.noticeEvents[0], 'turn-complete', '宿主 UI 用事件名区分每轮完成提示并改为固定显示')
  assert.equal(r.calls.dialogs.length, 0)
  r.runtime.dispose()
})

test('Runtime：连续两个完成事件的金额不会串——第二个排队，动画结束后用自带快照重建通知', () => {
  const r = makeRuntime({ chance: 0, prompt: '' }, '本轮 &任务消耗金额& 元')
  // 故意让可变快照变成下一轮的大额花费；通知必须使用 fire 时传入的冻结 amount。
  r.runtime.setSnapshot({ balance: BALANCE, period: 'peak', spend: { turnAmount: 9.99 }, work: { mode: 'idle' } })
  r.runtime.fire('turn-complete', { seq: 1, turn: 10, amount: 0.11 })
  r.runtime.fire('turn-complete', { seq: 2, turn: 11, amount: 0.22 })
  assert.equal(r.calls.notices.length, 1)
  assert.equal(r.calls.notices[0].text, '本轮 ¥0.11 元')
  const happyPlays = r.calls.plays.filter(([clip]) => clip === 'Happy')
  assert.equal(happyPlays.length, 1)
  happyPlays[0][1].onEnded()
  assert.equal(r.calls.notices.length, 2, '排队中的第二个完成事件应继续弹出')
  assert.equal(r.calls.notices[1].text, '本轮 ¥0.22 元', '不能读取已被下一轮覆盖的当前 turnAmount')
  r.runtime.dispose()
})

test('状态轮询：一次快照跨多轮时逐条补发完成事件并携带各自冻结金额；非正常结束仍触发 turn-interrupted', () => {
  const fired = []
  let snapshot = null
  const runtime = {
    setSnapshot(s) { snapshot = s }, setConditions() {},
    fire(name, payload) { fired.push(payload === undefined ? [name] : [name, payload]) },
  }
  const noop = () => {}
  const stateApi = createState({
    runtime, refreshBubble: noop, scheduleStartup: noop, settings: {}, saveSettings: noop,
    layout: noop, repositionForAnchor: noop, resolveFlip: noop, applyOpacity: noop, applyPlate: noop,
    isBubbleShown: () => false, getPendingInteractions: () => null, showApproval: noop,
  })
  const base = {
    balance: { low: false, ok: true }, work: { mode: 'idle' },
    tools: { ok: 0, fail: 0 }, errors: { count: 0 }, topUpSeq: 0,
    periodSeq: 0, period: 'peak', turnEnd: { seq: 0 }, turnEnds: [], spend: { turnAmount: 0 },
  }
  stateApi.applyState(base)
  assert.deepEqual(fired, [], '首次快照只建立基线，不误报')
  const e1 = { seq: 1, kind: 'completed', turn: 1, amount: 0.321 }
  const e2 = { seq: 2, kind: 'completed', turn: 2, amount: 0 }
  const e3 = { seq: 3, kind: 'aborted', turn: 3, amount: 0.888 }
  // 轮询跨度内完成了两轮，且快照里的当前 spend（可能是第三轮的 9.99）已经变化。
  stateApi.applyState({ ...base, turnEnd: e2, turnEnds: [e1, e2], spend: { turnAmount: 9.99 } })
  assert.equal(fired.length, 2, '同一轮询窗口内结束两轮要补发两条')
  assert.equal(fired[0][0], 'turn-complete')
  assert.equal(fired[0][1].amount, 0.321, '第一轮使用 turn/end 时冻结的金额')
  assert.equal(fired[0][1].seq, 1)
  assert.equal(fired[1][0], 'turn-complete')
  assert.equal(fired[1][1].amount, 0, '零消费的下一轮不能重复上一轮金额')
  assert.equal(fired[1][1].seq, 2)
  assert.equal(snapshot.spend.turnAmount, 9.99, '通知金额取自事件快照，不需要临时篡改当前 snapshot')
  stateApi.applyState({ ...base, turnEnd: e2, turnEnds: [e1, e2], spend: { turnAmount: 9.99 } })
  assert.equal(fired.length, 2, '已处理的序号不重复弹出')
  stateApi.applyState({ ...base, turnEnd: e3, turnEnds: [e1, e2, e3], spend: { turnAmount: 9.99 } })
  assert.deepEqual(fired[2], ['turn-interrupted'])
  stateApi.applyState({ ...base, turnEnd: { seq: 4, kind: 'completed', amount: 0.05 }, turnEnds: [e3, { seq: 4, kind: 'completed', amount: 0.05 }], spend: { turnAmount: 9.99 } })
  assert.equal(fired[3][0], 'turn-complete')
  assert.equal(fired[3][1].amount, 0.05)
  assert.equal(fired.length, 4)
  stateApi.dispose()
})
