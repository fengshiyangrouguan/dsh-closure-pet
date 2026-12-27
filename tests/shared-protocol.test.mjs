import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SCHEMA_VERSION, URL_PREFIX, STATE_PATH, CONFIG_PATH, HARDWARE_PATH,
  SETTINGS_DEFAULTS, SIZE_MIN, SIZE_MAX, OPACITY_MIN, normalizeSettings,
} from '../assets/src/shared/protocol.js'

test('协议版本与路径', () => {
  assert.ok(Number.isInteger(SCHEMA_VERSION) && SCHEMA_VERSION >= 1)
  assert.equal(URL_PREFIX, '/dsh-closure')
  assert.equal(STATE_PATH, '/dsh-closure/state')
  assert.equal(CONFIG_PATH, '/dsh-closure/config')
  assert.equal(HARDWARE_PATH, '/dsh-closure/hardware')
})

test('设置默认值', () => {
  assert.deepEqual({ ...SETTINGS_DEFAULTS }, {
    enabled: true, displayScope: 'window', mirror: 'auto', size: 1, bubble: true,
    bubbleFontSize: 100, bubbleTiers: true,
    turnEndMessage: '博士！工作完成了！一共消费&任务消耗金额&，欢迎下次光临哦~',
    approvalPrompt: '博士！有文件需要您签字确认一下哦',
    rechargePinChance: 0.05, rechargePinPrompt: '博士，这是你的充值余额！',
    snapStrength: 200, opacity: 1, sound: true, volume: 0.7,
    voice: false, voiceLang: 'zh', voiceVolume: 0.7,
    lowThreshold: 10, idleChatterMinutes: 10, idleChatterChance: 0.5,
    plate: false, schedulePlate: true, pomodoroPlate: true,
    platePosition: 'bottom', platePositionLocked: false,
    plateMetrics: ['cpuUsage', 'ramPercent', 'gpuUsage'], bubbleClock: true,
    offwork: '17:30', workSchedule: null, dialogues: {},
  })
  assert.ok(SIZE_MIN < SIZE_MAX)
  assert.ok(OPACITY_MIN >= 0 && OPACITY_MIN < 1)
})

test('normalizeSettings 接受合法字段', () => {
  const out = normalizeSettings({
    displayScope: 'desktop', mirror: 'always', size: 1.5, bubble: false,
    bubbleFontSize: 88, bubbleTiers: false, turnEndMessage: '完成了', approvalPrompt: '请确认',
    rechargePinChance: 0.35, rechargePinPrompt: '余额在此',
    snapStrength: 200, opacity: 0.8, sound: false, volume: 0.1,
    voice: true, voiceLang: 'ja', voiceVolume: 0.4,
    lowThreshold: 25, idleChatterMinutes: 2, idleChatterChance: 0.5,
    plate: true, platePosition: 'top', platePositionLocked: true,
    schedulePlate: false, pomodoroPlate: true,
    plateMetrics: ['gpuPower', 'cpuBusiest', 'gpuPower', 'invalid'], dialogues: { idle: ['你好'] },
  })
  assert.deepEqual(out, {
    enabled: true, displayScope: 'desktop', mirror: 'always', size: 1.5, bubble: false,
    bubbleFontSize: 88, bubbleTiers: false, turnEndMessage: '完成了', approvalPrompt: '请确认',
    rechargePinChance: 0.35, rechargePinPrompt: '余额在此',
    snapStrength: 200, opacity: 0.8, sound: false, volume: 0.1,
    voice: true, voiceLang: 'ja', voiceVolume: 0.4,
    lowThreshold: 25, idleChatterMinutes: 2, idleChatterChance: 0.5,
    plate: true, platePosition: 'top', platePositionLocked: true,
    schedulePlate: false, pomodoroPlate: true,
    plateMetrics: ['cpuBusiest', 'gpuPower'], bubbleClock: true,
    offwork: '17:30', workSchedule: null, dialogues: { idle: ['你好'] },
  })
  assert.equal(normalizeSettings({ platePosition: 'left' }).platePosition, 'bottom')
  assert.deepEqual(normalizeSettings({ plateMetrics: [] }).plateMetrics, [])
})

test('normalizeSettings 夹取越界值', () => {
  const out = normalizeSettings({ size: 99, opacity: 0, volume: 2 })
  assert.equal(out.size, SIZE_MAX)
  assert.equal(out.opacity, OPACITY_MIN)
  assert.equal(out.volume, 1)
  assert.equal(normalizeSettings({ size: -5 }).size, SIZE_MIN)
})

test('normalizeSettings 忽略非法值与缺失字段', () => {
  const base = { mirror: 'never', size: 1.2, bubble: false, opacity: 0.7, sound: false, volume: 0.3 }
  const out = normalizeSettings({ mirror: 'bogus', bubble: 'yes', opacity: 'x' }, base)
  assert.deepEqual(out, base)
  assert.deepEqual(normalizeSettings(null, base), base)
  assert.deepEqual(normalizeSettings({}, base), base)
})

test('normalizeSettings 不修改入参', () => {
  const raw = { size: 5 }
  const base = { ...SETTINGS_DEFAULTS, size: 1 }
  const out = normalizeSettings(raw, base)
  assert.equal(raw.size, 5)
  assert.equal(base.size, 1)
  assert.equal(out.size, SIZE_MAX)
  assert.notEqual(out, base)
})

test('旧 bubbleScale 只迁移为字号，新边界与分级开关归一化', () => {
  assert.equal(normalizeSettings({ bubbleScale: 10 }).bubbleFontSize, 50)
  assert.equal(normalizeSettings({ bubbleScale: 999 }).bubbleFontSize, 100)
  assert.equal(normalizeSettings({ bubbleScale: 150 }).bubbleFontSize, 100)
  assert.equal(normalizeSettings({ bubbleScale: 150, bubbleFontSize: 67 }).bubbleFontSize, 67)
  assert.equal(normalizeSettings({ bubbleFontSize: 73.6 }).bubbleFontSize, 74)
  assert.equal(normalizeSettings({ bubbleFontSize: 10 }).bubbleFontSize, 50)
  assert.equal('bubbleScale' in normalizeSettings({ bubbleScale: 150 }), false)
  assert.equal(normalizeSettings({ rechargePinChance: 2 }).rechargePinChance, 1)
  assert.equal(normalizeSettings({ rechargePinChance: -1 }).rechargePinChance, 0)
  assert.equal(normalizeSettings({ bubbleTiers: false }).bubbleTiers, false)
  assert.equal(normalizeSettings({ bubbleTiers: 'no' }).bubbleTiers, true)
})

test('snapStrength 归一化', () => {
  assert.equal(normalizeSettings({ snapStrength: -5 }).snapStrength, 0)
  assert.equal(normalizeSettings({ snapStrength: 500 }).snapStrength, 200)
  assert.equal(normalizeSettings({ snapStrength: 75 }).snapStrength, 75)
})
