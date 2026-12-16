import test from 'node:test'
import assert from 'node:assert/strict'
import { initialSchedule } from '../assets/src/shared/work-schedule.js'
import { scheduleReadout } from '../assets/src/ui/time-plate.js'

const week = initialSchedule('18:15')
week.enabled = true
week.days[0][2].enabled = true

test('按秒显示到本段结束的时间，边界时刻直接切换下一目标', () => {
  const read = (h, m, s) => scheduleReadout({ workSchedule: week }, new Date(2026, 11, 14, h, m, s))
  assert.deepEqual(read(8, 59, 59), { label: '距上班', target: '09:00', text: '00:00:01' })
  assert.deepEqual(read(9, 0, 0), { label: '距午休', target: '12:00', text: '03:00:00' })
  assert.deepEqual(read(11, 59, 59), { label: '距午休', target: '12:00', text: '00:00:01' })
  assert.deepEqual(read(12, 0, 0), { label: '距下午上班', target: '14:00', text: '02:00:00' })
  assert.deepEqual(read(17, 50, 30), { label: '距晚休', target: '18:15', text: '00:24:30' })
  assert.deepEqual(read(18, 15, 0), { label: '距晚班', target: '19:00', text: '00:45:00' })
  assert.deepEqual(read(19, 15, 1), { label: '距下班', target: '21:00', text: '01:44:59' })
  assert.equal(read(21, 0, 0).text, '已下班')
})

test('休息日和统一下班时间可在不显示气泡、不开硬件时独立使用', () => {
  const date = new Date(2026, 11, 20, 13, 30, 22)
  const settings = { plate: false, bubble: false, offwork: '22:30', workSchedule: week }
  assert.equal(scheduleReadout(settings, date).text, '休息日')
  settings.workSchedule = null
  assert.deepEqual(scheduleReadout(settings, date), { label: '距下班', target: '22:30', text: '08:59:38' })
})
