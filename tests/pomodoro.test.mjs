import test from 'node:test'
import assert from 'node:assert/strict'
import { createPomodoro } from '../assets/src/core/pomodoro.js'

function fixture(t) {
  let time = +new Date(2026, 11, 15, 9)
  let saved
  const alerts = []
  const original = globalThis.localStorage
  globalThis.localStorage = {
    getItem: () => saved,
    setItem: (_, value) => { saved = value },
  }
  const create = () => createPomodoro({ now: () => time, alarm: view => alerts.push(view), render() {} })
  let timer = create()
  t.after(() => { timer.dispose(); globalThis.localStorage = original })
  return {
    get timer() { return timer },
    alerts,
    advance(ms) { time += ms; timer.tick() },
    reload() { timer.dispose(); timer = create(); timer.tick() },
  }
}

test('番茄钟：暂停与刷新保留剩余时间，重置不增加轮数', t => {
  const f = fixture(t)
  assert.equal(f.timer.snapshot().text, '25:00')
  f.timer.configure('focus', 1)
  f.timer.toggle()
  f.advance(10200)
  f.timer.toggle()
  f.advance(180000)
  f.reload()
  assert.equal(f.timer.snapshot().text, '00:50')
  assert.equal(f.timer.snapshot().running, false)
  f.timer.toggle()
  f.advance(48000)
  f.reload()
  assert.equal(f.timer.snapshot().text, '00:02')
  f.timer.reset()
  assert.equal(f.timer.snapshot().today, 0)
  assert.equal(f.timer.snapshot().text, '01:00')
  assert.deepEqual(f.alerts, [])
})

test('番茄钟：累计四轮长休，单次响铃，不自动开始新一轮', t => {
  const f = fixture(t)
  for (let i = 1; i <= 4; ++i) {
    f.timer.toggle()
    f.advance(25 * 60000)
    f.timer.tick()
    assert.equal(f.timer.snapshot().today, i)
    assert.equal(f.timer.snapshot().text, i === 4 ? '15:00' : '05:00')
    if (i < 4) f.timer.reset()
  }
  assert.deepEqual(f.alerts.map(view => view.phase), ['short', 'short', 'short', 'long'])
  f.advance(15 * 60000)
  f.reload()
  assert.equal(f.alerts.length, 5)
  assert.equal(f.alerts[4].phase, 'focus')
  assert.equal(f.timer.snapshot().active, false)
  f.advance(86400000)
  assert.equal(f.timer.snapshot().today, 0)
})

test('番茄钟：限制时长，延迟唤醒后按真实截止时间补算且不重复提醒', t => {
  const f = fixture(t)
  for (const n of [0, 1.5, NaN, 121]) f.timer.configure('focus', n)
  f.timer.configure('short', 2)
  f.timer.toggle()
  f.timer.configure('focus', 1)
  assert.equal(f.timer.snapshot().text, '25:00')
  f.advance(26 * 60000)
  assert.equal(f.timer.snapshot().text, '01:00')
  f.advance(60000)
  assert.equal(f.alerts.length, 2)
  f.timer.toggle()
  f.advance(3600000)
  assert.equal(f.timer.snapshot().today, 2)
  assert.equal(f.timer.snapshot().active, false)
  assert.equal(f.alerts.length, 2)
})
