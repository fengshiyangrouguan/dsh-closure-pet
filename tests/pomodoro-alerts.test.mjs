import test from 'node:test'
import assert from 'node:assert/strict'
import { alertOptions, chime, createPomodoroAlerts } from '../assets/src/core/pomodoro-alerts.js'
import { createMachine } from '../assets/src/anim/machine.js'
import { menuLayout } from '../assets/src/ui/panel.js'

const durations = { short: 5, long: 15, focus: 25 }
const rest = { phase: 'long', label: '长休', durations }
const ready = { phase: 'focus', label: '专注', durations }

function fixture(env = {}) {
  const settings = { volume: 0.35, sound: false }
  const events = []
  let saved
  env.localStorage = { getItem: () => saved, setItem: (_, value) => { saved = value } }
  const create = () => createPomodoroAlerts({
    env, settings,
    bubble: {
      alarm(copy, confirm) { events.push([copy.title, copy.body, confirm]) },
      dismissAlarm() {},
    },
    fire: name => events.push(name),
    ensureAudio() { events.push('sound') },
  })
  return { events, settings, create, alerts: create() }
}

test('提醒设置继承已有静音偏好，过滤异常数据并按当前客户端保存', () => {
  const { alerts, create, settings } = fixture()
  assert.deepEqual(alertOptions({ repeats: -5, confirm: 1, volume: 99 }, settings), {
    bell: false, bubble: true, motion: true, confirm: false, speech: false,
    volume: 0.35, repeats: 1, notify: false,
  })
  alerts.set('volume', 0)
  alerts.set('bell', true)
  alerts.set('repeats', 3)
  const restored = create().options()
  assert.equal(restored.volume, 0)
  assert.equal(restored.bell, true)
  assert.equal(restored.repeats, 3)
  assert.equal(settings.sound, false)
})

test('专注和休息使用不同动作，不触发到账提示或日常台词', () => {
  for (const [event, clip] of [['focus-complete', 'Celebrate'], ['break-complete', 'Happy']]) {
    const machine = createMachine()
    const fx = machine.dispatch({ type: 'FIRE', name: event })
    assert.deepEqual(fx.map(e => [e.type, e.clip]), [['play', clip]])
  }
})

test('桌面通知和其他渠道可分别关闭，禁用桌宠后不再提醒', async () => {
  const notifications = []
  const { alerts, events, settings } = fixture({ __petDesktop: { notifyPomodoro: (...args) => notifications.push(args) } })
  alerts.set('confirm', true)
  await alerts.enableNotifications()
  alerts.trigger(rest)
  assert.deepEqual(events, [['专注完成', '博士，长休 15 分钟吧！', true], 'focus-complete'])
  alerts.set('motion', false)
  alerts.set('bubble', false)
  alerts.trigger(ready)
  settings.enabled = false
  alerts.trigger(rest)
  assert.equal(events.length, 2)
  assert.deepEqual(notifications, [['focus-complete', 15], ['break-complete', 25]])
})

test('网页通知仅在主动开启时申请权限，拒绝后保留气泡', async () => {
  let requests = 0
  const web = { permission: 'default', async requestPermission() { requests++; web.permission = 'denied' } }
  const { alerts, events } = fixture({ Notification: web })
  alerts.trigger(rest)
  assert.equal(requests, 0)
  assert.equal(await alerts.enableNotifications(), false)
  alerts.trigger(ready)
  assert.equal(requests, 1)
  assert.equal(events[2][0], '休息结束')
})

test('语音只选用本机中文声音，通知静音，确认后停止', async () => {
  const lines = []
  const notices = []
  class Notification {
    static permission = 'granted'
    constructor(title, options) { notices.push({ title, ...options }) }
    close() { notices.push('closed') }
  }
  const synth = {
    getVoices: () => [{ lang: 'zh-CN' }, { lang: 'en-US', localService: true }, { lang: 'zh-CN', localService: true }],
    speak(line) { this.speaking = true; lines.push(line) },
    cancel() { this.speaking = false },
  }
  const { alerts } = fixture({
    Notification, speechSynthesis: synth,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text } },
  })
  alerts.set('speech', true)
  await alerts.enableNotifications()
  alerts.trigger(rest)
  assert.equal(lines[0].voice.localService, true)
  assert.equal(lines[0].lang, 'zh-CN')
  assert.equal(lines[0].text, '博士，该休息一下啦！')
  assert.equal(notices[0].silent, true)
  alerts.clear()
  assert.equal(synth.speaking, false)
  assert.equal(notices[1], 'closed')
})

test('三音铃按设置重复，确认时停止所有预排音符', () => {
  const starts = []
  let stopped = 0
  const ctx = {
    currentTime: 1,
    createOscillator: () => ({
      frequency: {}, connect() {}, start(t) { starts.push(t) }, stop(t) { if (t === undefined) stopped++ },
    }),
    createGain: () => ({
      connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    }),
  }
  chime(ctx, 0, 2)
  const stop = chime(ctx, 0.6, 3)
  assert.equal(starts.length, 9)
  assert.equal(starts[3], 2.6)
  stop()
  assert.equal(stopped, 9)
})

test('设置副面板在左右两侧都不遮挡主面板，窄窗口切换为单页', () => {
  const layout = (x, width) => menuLayout(x, 500, { w: 240, h: 200 },
    { w: 234, h: 396 }, { w: 294, h: 511 }, width, 600)
  for (const width of [552, 720, 1920]) {
    for (const x of [0, width / 2 - 120, width - 240]) {
      const { left, sideLeft, sideTop, single } = layout(x, width)
      assert.equal(single, false)
      assert(left + 234 + 8 <= sideLeft || sideLeft + 294 + 8 <= left)
      assert(Math.min(left, sideLeft, sideTop) >= 8)
      assert(Math.max(left + 234, sideLeft + 294) <= width - 8)
      assert(sideTop + 511 <= 592)
    }
  }
  assert.equal(layout(50, 350).single, true)
})
