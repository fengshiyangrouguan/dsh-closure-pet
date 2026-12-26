// dsh-closure-pet — 前后端共享协议
//
// 宿主（lib/）与浏览器（assets/src/）都 import 这个文件：
//   · URL 前缀与 /state、/config 路径
//   · 协议版本（/state、/config 响应里带 schemaVersion/version）
//   · 设置默认值与归一化规则（宿主落盘、浏览器 localStorage 共用同一套 clamp）
//
// 该文件必须保持「纯数据 + 纯函数」：宿主直接 import，浏览器侧由 esbuild 打进 lib/client.js。

import { OFFWORK_DEFAULT, OFFWORK_RE, normalizeSchedule } from './work-schedule.js'
export { OFFWORK_DEFAULT, OFFWORK_RE }

export const SCHEMA_VERSION = 1

export const URL_PREFIX = '/dsh-closure'
export const STATE_PATH = URL_PREFIX + '/state'
export const CONFIG_PATH = URL_PREFIX + '/config'
export const HARDWARE_PATH = URL_PREFIX + '/hardware'

// 同一个桌宠前端会挂到两种宿主上：DSH 窗口内的实例只服从窗口范围；
// 独立桌面实例由显示控制器在桌面范围时启动，只要总开关开启就应显示。
export function isPetVisibleOn(surface, settings) {
  if (!settings || settings.enabled === false) return false
  if (surface === 'desktop') return true
  return settings.displayScope !== 'desktop'
}

export const SIZE_MIN = 0.6
export const SIZE_MAX = 2.0
export const OPACITY_MIN = 0.3
export const SNAP_STRENGTH_MIN = 0
export const SNAP_STRENGTH_MAX = 200

// —— 气泡字号（v3.6 起仅保留字号调节）——
// 以 3.4.x 的默认字号为 100%（上限）：气泡的宽、高、内边距、行高都会随字号一起自适应，
// 文本按内容自动换行并完整展开（不截断、不滚动）。50 / 75 / 100 是「小 / 中 / 大」三个固定挡位，
// 滑杆在 50%–100% 之间逐 % 连续可调。
export const BUBBLE_FONT_SIZE_MIN = 50
export const BUBBLE_FONT_SIZE_MAX = 100
export const BUBBLE_FONT_SIZE_DEFAULT = 100
export const BUBBLE_FONT_SIZE_PRESETS = Object.freeze([
  Object.freeze({ id: 'small', label: '小', value: 50 }),
  Object.freeze({ id: 'medium', label: '中', value: 75 }),
  Object.freeze({ id: 'large', label: '大', value: 100 }),
])

// —— 每轮工作任务结束提示语（v3.6）——
// '&任务消耗金额&' 会在气泡显示前替换成本轮实际花费（人民币，两位小数）。
export const TURN_END_AMOUNT_TOKEN = '&任务消耗金额&'
export const TURN_END_MESSAGE_DEFAULT = '博士！工作完成了！一共消费&任务消耗金额&，欢迎下次光临哦~'
export const TURN_END_MESSAGE_MAX = 200

/** 把 50%–100% 的气泡字号值夹到合法区间并取整；非法值使用 fallback。 */
export function normalizeBubbleFontSize(value, fallback) {
  var fb = fallback === undefined ? BUBBLE_FONT_SIZE_DEFAULT : Number(fallback)
  if (!Number.isFinite(fb)) fb = BUBBLE_FONT_SIZE_DEFAULT
  var n = Number(value)
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) {
    return Math.min(BUBBLE_FONT_SIZE_MAX, Math.max(BUBBLE_FONT_SIZE_MIN, fb))
  }
  return Math.min(BUBBLE_FONT_SIZE_MAX, Math.max(BUBBLE_FONT_SIZE_MIN, Math.round(n)))
}

/** 每轮结束提示语归一化：允许留空（留空 = 不弹本轮结束气泡），保留占位符原文。 */
export function normalizeTurnEndMessage(value) {
  if (typeof value !== 'string') return TURN_END_MESSAGE_DEFAULT
  return value.replace(/\r\n?/g, '\n').trim().slice(0, TURN_END_MESSAGE_MAX)
}

/** 用本轮任务消耗金额替换提示语中的 &任务消耗金额& 占位符（所有出现位置都会替换）。 */
export function formatTurnEndMessage(template, amount) {
  const message = normalizeTurnEndMessage(template)
  if (!message) return ''
  const n = Number(amount)
  const cost = '¥' + (Number.isFinite(n) ? Math.max(0, n) : 0).toFixed(2)
  return message.split(TURN_END_AMOUNT_TOKEN).join(cost)
}

// —— 权限申请提示语（v3.7）——
// 待审核气泡展示的提示语；留空时回退为默认提示，审批状态本身始终会显示。
export const APPROVAL_PROMPT_DEFAULT = '博士！有文件需要您签字确认一下哦'
export const APPROVAL_PROMPT_MAX = 120

/** 权限申请提示语归一化：去掉首尾空白并限制长度；空白或非法值回退为默认提示语。 */
export function normalizeApprovalPrompt(value) {
  if (typeof value !== 'string') return APPROVAL_PROMPT_DEFAULT
  return value.replace(/\r\n?/g, '\n').trim().slice(0, APPROVAL_PROMPT_MAX).trim() || APPROVAL_PROMPT_DEFAULT
}

// —— 点击互动 · 固定显示 DeepSeek 充值余额 ——
export const RECHARGE_PIN_CHANCE_DEFAULT = 0.05
export const RECHARGE_PIN_PROMPT_DEFAULT = '博士，这是你的充值余额！'
export const RECHARGE_PIN_PROMPT_MAX = 120

/** 自定义提示语归一化：允许留空（只显示标题与金额），去掉首尾空白并限制长度。 */
export function normalizeRechargePinPrompt(value) {
  if (typeof value !== 'string') return RECHARGE_PIN_PROMPT_DEFAULT
  return value.replace(/\r\n?/g, '\n').trim().slice(0, RECHARGE_PIN_PROMPT_MAX)
}

/** 当前余额快照里是否包含可用的 DeepSeek 账户充值余额（不含赠送额度）。 */
export function hasRechargeBalance(balance) {
  if (!balance || balance.ok !== true) return false
  if (balance.recharge === null || balance.recharge === undefined || balance.recharge === '') return false
  return Number.isFinite(Number(balance.recharge))
}

/**
 * 点击互动是否触发「固定显示充值余额」：由概率决定，并且必须有可用的最新余额。
 * chance 为 0–1 的小数；0 / 非法值永不触发，1 必触发。
 */
export function rollRechargePin(chance, balance, random) {
  if (!hasRechargeBalance(balance)) return false
  var c = Number(chance)
  if (!Number.isFinite(c) || c <= 0) return false
  if (c >= 1) return true
  var rnd = typeof random === 'function' ? random() : Math.random()
  return rnd < c
}

export const PLATE_METRIC_GROUPS = [
  { label: 'CPU', metrics: [
    ['cpuUsage', '总占用'], ['cpuBusiest', '最忙逻辑核占用'],
    ['cpuClock', '频率（系统报告）'], ['cpuThreads', '逻辑处理器数'], ['cpuModel', '型号'],
  ] },
  { label: '内存', metrics: [
    ['ramPercent', '占用率'], ['ramUsed', '已用 / 总量'],
    ['ramAvailable', '可用容量'], ['ramTotal', '总容量'],
  ] },
  { label: 'GPU', metrics: [
    ['gpuUsage', '核心占用'], ['gpuVramPercent', '显存占用率'], ['gpuVram', '已用 / 总显存'],
    ['gpuTemp', '温度'], ['gpuClock', '核心频率'], ['gpuMemClock', '显存频率'],
    ['gpuMemActivity', '显存读写活跃度'], ['gpuPower', '功耗'],
    ['gpuPowerLimit', '功耗上限'], ['gpuFan', '风扇转速百分比'],
    ['gpuState', '性能状态'], ['gpuModel', '型号'],
  ] },
]
export const PLATE_METRIC_IDS = PLATE_METRIC_GROUPS.flatMap(({ metrics }) => metrics.map(([id]) => id))
export const DEFAULT_PLATE_METRICS = Object.freeze(['cpuUsage', 'ramPercent', 'gpuUsage'])

export function normalizePlateMetrics(metrics) {
  if (!Array.isArray(metrics)) return DEFAULT_PLATE_METRICS
  return PLATE_METRIC_IDS.filter((id) => metrics.includes(id))
}

// 设置页低频项
export const LOW_THRESHOLD_DEFAULT = 10
export const IDLE_CHATTER_MINUTES_DEFAULT = 10
export const IDLE_CHATTER_CHANCE_DEFAULT = 0.5
export const DIALOGUE_KEYS = [
  'idle', 'sadIdle', 'thinkIdle',
  'lowBalance', 'credited', 'peakTime', 'valleyTime',
  'turnInterrupted', 'error', 'toolSuccess', 'turnEnd',
  'interact', 'interactIdle', 'interactSadIdle', 'interactThinkIdle',
]

export function normalizeDialogues(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const key of DIALOGUE_KEYS) {
    const list = raw[key]
    if (!Array.isArray(list)) continue
    const rows = list
      .map((item) => String(item == null ? '' : item).trim())
      .filter(Boolean)
      .slice(0, 40)
      .map((item) => item.slice(0, 200))
    if (rows.length) out[key] = rows
  }
  return out
}

export const DISPLAY_SCOPES = Object.freeze(['window', 'desktop'])

export function normalizeDisplayScope(value, fallback = 'window') {
  return DISPLAY_SCOPES.includes(value) ? value : (DISPLAY_SCOPES.includes(fallback) ? fallback : 'window')
}

export const SETTINGS_DEFAULTS = Object.freeze({
  enabled: true,
  // enabled 是桌宠总开关；开启后只在 displayScope 选择的一处显示，绝不两处同时显示。
  displayScope: 'window',
  mirror: 'auto',
  size: 1,
  bubble: true,
  // 仅字号：100 = 3.4.x 默认字号且为上限；气泡宽高、间距与行高随字号自动缩放
  bubbleFontSize: BUBBLE_FONT_SIZE_DEFAULT,
  // 分级排版：金额大、辅助信息小的多字号排版（关掉后统一字号）
  bubbleTiers: true,
  // 每轮工作任务结束时弹出的提示语；&任务消耗金额& 为动态占位符
  turnEndMessage: TURN_END_MESSAGE_DEFAULT,
  // 待审核气泡展示的提示语；留空回退为默认提示
  approvalPrompt: APPROVAL_PROMPT_DEFAULT,
  // 点击互动：有概率固定显示 DeepSeek 账户「充值余额」；0 = 关闭，1 = 每次点击
  rechargePinChance: RECHARGE_PIN_CHANCE_DEFAULT,
  rechargePinPrompt: RECHARGE_PIN_PROMPT_DEFAULT,
  // 边缘吸附强度：200% = 旧行为（屏幕外侧 1/4），0% = 不吸附
  snapStrength: SNAP_STRENGTH_MAX,
  opacity: 1,
  sound: true,
  volume: 0.7,
  voice: false,
  voiceLang: 'zh',
  voiceVolume: 0.7,
  lowThreshold: LOW_THRESHOLD_DEFAULT,
  idleChatterMinutes: IDLE_CHATTER_MINUTES_DEFAULT,
  idleChatterChance: IDLE_CHATTER_CHANCE_DEFAULT,
  // 硬件状态挂牌：默认关闭；位置默认在桌宠下方。
  plate: false,
  schedulePlate: true,
  pomodoroPlate: true,
  platePosition: 'bottom',
  platePositionLocked: false,
  plateMetrics: DEFAULT_PLATE_METRICS,
  // 常规气泡：时间/日期/距下班倒计时 + 一句台词；关掉后退回余额账单
  bubbleClock: true,
  // 下班时间 'HH:MM'，用来算倒计时
  offwork: OFFWORK_DEFAULT,
  workSchedule: null,
  dialogues: {},
})

/**
 * 把外部传进来的设置补丁归一化到合法范围；非法字段保持 base 的值。
 * 不修改入参，返回新对象。
 */
export function normalizeSettings(raw, base) {
  const out = { ...(base || SETTINGS_DEFAULTS) }
  // v3.6 取消宽/高独立设置：无论旧配置还是旧调用方传入 base，都不再保留这两个字段。
  delete out.bubbleWidth
  delete out.bubbleHeight
  delete out.bubbleScale
  if (!raw || typeof raw !== 'object') return out
  if (raw.mirror === 'auto' || raw.mirror === 'always' || raw.mirror === 'never') out.mirror = raw.mirror
  const size = Number(raw.size)
  if (Number.isFinite(size)) out.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, size))
  if (typeof raw.bubble === 'boolean') out.bubble = raw.bubble
  // 单桌宠只有一个总开关与一个互斥的显示范围；旧 desktopWindow 镜像不再保存或参与控制。
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled
  if (raw.displayScope !== undefined) out.displayScope = normalizeDisplayScope(raw.displayScope, out.displayScope)
  delete out.desktopWindow
  // 兼容 3.4.x：旧版只有一个 bubbleScale（50–200）。现在它只映射为字号，
  // 上限是「现版默认」100%，旧值高于 100 的部分按 100 处理；旧 width/height 字段直接忽略。
  if (raw.bubbleScale !== undefined && raw.bubbleFontSize === undefined) {
    const legacy = Number(raw.bubbleScale)
    if (Number.isFinite(legacy)) {
      out.bubbleFontSize = Math.min(BUBBLE_FONT_SIZE_MAX, Math.max(BUBBLE_FONT_SIZE_MIN, Math.round(legacy)))
    }
  }
  if (raw.bubbleFontSize !== undefined) {
    out.bubbleFontSize = normalizeBubbleFontSize(raw.bubbleFontSize, out.bubbleFontSize)
  }
  if (typeof raw.turnEndMessage === 'string') {
    out.turnEndMessage = normalizeTurnEndMessage(raw.turnEndMessage)
  }
  if (typeof raw.approvalPrompt === 'string') {
    out.approvalPrompt = normalizeApprovalPrompt(raw.approvalPrompt)
  }
  const rechargePinChance = Number(raw.rechargePinChance)
  if (raw.rechargePinChance !== undefined && Number.isFinite(rechargePinChance)) {
    out.rechargePinChance = Math.min(1, Math.max(0, rechargePinChance))
  }
  if (typeof raw.rechargePinPrompt === 'string') {
    out.rechargePinPrompt = normalizeRechargePinPrompt(raw.rechargePinPrompt)
  }
  if (typeof raw.bubbleTiers === 'boolean') out.bubbleTiers = raw.bubbleTiers
  const snapStrength = Number(raw.snapStrength)
  if (Number.isFinite(snapStrength)) {
    out.snapStrength = Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, snapStrength))
  }
  const opacity = Number(raw.opacity)
  if (Number.isFinite(opacity)) out.opacity = Math.min(1, Math.max(OPACITY_MIN, opacity))
  if (typeof raw.sound === 'boolean') out.sound = raw.sound
  const volume = Number(raw.volume)
  if (Number.isFinite(volume)) out.volume = Math.min(1, Math.max(0, volume))
  if (typeof raw.voice === 'boolean') out.voice = raw.voice
  if (raw.voiceLang === 'zh' || raw.voiceLang === 'ja') out.voiceLang = raw.voiceLang
  const voiceVolume = Number(raw.voiceVolume)
  if (Number.isFinite(voiceVolume)) out.voiceVolume = Math.min(1, Math.max(0, voiceVolume))
  const lowThreshold = Number(raw.lowThreshold)
  if (Number.isFinite(lowThreshold)) out.lowThreshold = Math.min(1000000, Math.max(0, lowThreshold))
  const idleChatterMinutes = Number(raw.idleChatterMinutes)
  if (Number.isFinite(idleChatterMinutes)) out.idleChatterMinutes = Math.min(1440, Math.max(0, idleChatterMinutes))
  const idleChatterChance = Number(raw.idleChatterChance)
  if (Number.isFinite(idleChatterChance)) out.idleChatterChance = Math.min(1, Math.max(0, idleChatterChance))
  if (typeof raw.plate === 'boolean') out.plate = raw.plate
  if (typeof raw.schedulePlate === 'boolean') out.schedulePlate = raw.schedulePlate
  if (typeof raw.pomodoroPlate === 'boolean') out.pomodoroPlate = raw.pomodoroPlate
  if (raw.platePosition === 'top' || raw.platePosition === 'bottom') out.platePosition = raw.platePosition
  if (typeof raw.platePositionLocked === 'boolean') out.platePositionLocked = raw.platePositionLocked
  if (Array.isArray(raw.plateMetrics)) out.plateMetrics = normalizePlateMetrics(raw.plateMetrics)
  if (typeof raw.bubbleClock === 'boolean') out.bubbleClock = raw.bubbleClock
  if (raw.offwork !== undefined && OFFWORK_RE.test(String(raw.offwork))) out.offwork = String(raw.offwork)
  if (raw.workSchedule !== undefined) out.workSchedule = normalizeSchedule(raw.workSchedule, out.workSchedule)
  if (raw.dialogues && typeof raw.dialogues === 'object') {
    out.dialogues = { ...normalizeDialogues(out.dialogues), ...normalizeDialogues(raw.dialogues) }
  }
  return out
}

/**
 * 从磁盘读取旧配置时的迁移：v3.8 及以前没有 displayScope，且启用状态可能来自两个独立开关。
 * 只要旧版任一处开着就保留总开关为开；显示范围统一采用升级默认值「DSH 窗口内」。
 * 已经保存了 displayScope 的新配置不再走旧字段 OR，也不保留 desktopWindow。
 */
export function normalizeStoredSettings(raw, base) {
  if (!raw || typeof raw !== 'object') return normalizeSettings(raw, base)
  const hasScope = DISPLAY_SCOPES.includes(raw.displayScope)
  if (!hasScope) {
    let enabled = raw.enabled !== false
    if (raw.enabled === undefined && raw.desktopWindow === true) enabled = true
    if (raw.desktopWindow === true) enabled = true
    return normalizeSettings({ ...raw, enabled, displayScope: 'window' }, base)
  }
  return normalizeSettings(raw, base)
}
