import test from 'node:test'
import assert from 'node:assert/strict'
import { clockInfo } from '../assets/src/ui/clocktext.js'
import { initialSchedule, normalizeSchedule, dayError } from '../assets/src/shared/work-schedule.js'
import { normalizeSettings } from '../assets/src/shared/protocol.js'
import { createState } from '../assets/src/io/state.js'
import { makeScheduleEditor } from '../assets/src/ui/schedule-editor.js'

// 2026-12-14 是周一。以本地时间创建，不能受测试机时区影响。
const at = (day, hour, minute = 0) => new Date(2026, 11, 14 + day, hour, minute)
const weekly = () => ({ ...initialSchedule('18:15'), enabled: true })

test('旧配置沿用单个下班时间，切回统一模式保留每周作息', () => {
  const old = normalizeSettings({ offwork: '18:15' })
  assert.equal(old.workSchedule, null)
  assert.equal(clockInfo(at(6, 18), old.offwork).countdown, '距下班 还有 15 分')
  assert.equal(clockInfo(at(0, 16), '25:01').offwork, '17:30')
  const s = weekly()
  s.days[0][1].end = '16:30'
  assert.equal(clockInfo(at(0, 17), old.offwork, s).off, true)
  s.enabled = false
  assert.deepEqual(clockInfo(at(0, 17), old.offwork, s), clockInfo(at(0, 17), old.offwork))
  assert.equal(normalizeSettings({ workSchedule: s }).workSchedule.days[0][1].end, '16:30')
})

test('三段工作、段间休息和精确的起止边界', () => {
  const s = weekly()
  s.days[0][2].enabled = true
  const text = (h, m) => clockInfo(at(0, h, m), '17:30', s).countdown
  assert.match(text(8, 59), /距上班 还有 1 分/)
  assert.match(text(9), /距午休 还有 03 时 00 分/)
  assert.match(text(11, 59), /距午休 还有 1 分/)
  assert.match(text(12), /距下午上班 还有 02 时 00 分/)
  assert.match(text(14), /距晚休/)
  assert.match(text(18, 15), /距晚班 还有 45 分/)
  assert.match(text(19), /距下班 还有 02 时 00 分/)
  assert.match(text(21), /已经下班/)
  assert.equal(clockInfo(at(0, 10), '', s).offwork, '21:00')
})

test('按星期独立，跳过未启用时段，支持半天、休息日及周日到周一', () => {
  const s = weekly()
  s.days[1][1].enabled = false
  s.days[6][2].enabled = true
  assert.match(clockInfo(at(1, 10), '', s).countdown, /距下班/)
  assert.match(clockInfo(at(1, 12), '', s).countdown, /已经下班/)
  assert.match(clockInfo(at(5, 9), '', s).countdown, /今天休息/)
  assert.match(clockInfo(at(6, 20), '', s).countdown, /距下班/)
  assert.equal(clockInfo(at(7, 10), '', s).offwork, '18:15')
})

test('拦截不完整、跨天、重叠和非法时间，允许相邻时段', () => {
  const s = weekly()
  const day = s.days[0]
  day[1].start = day[0].end
  assert.equal(dayError(day), '')
  assert.match(clockInfo(at(0, 12), '', s).countdown, /距下班/)
  const saved = normalizeSchedule(s)
  assert.notEqual(saved.days[0][1], day[1])
  for (const invalid of ['11:59', '18:15', '22:00', '9:00', '', '24:00', '13:60']) {
    day[1].start = invalid
    assert.ok(dayError(day))
    assert.equal(normalizeSchedule(s, saved), saved)
  }
  assert.equal(normalizeSchedule({ enabled: true, days: [] }), null)
  assert.equal(normalizeSchedule({ enabled: true, days: Array(7) }), null)
  assert.equal(normalizeSchedule({ enabled: true, days: Array(7).fill([null, null, null]) }), null)
})

test('从宿主恢复排班，桌面副窗跟随新设置，其他状态更新不改变排班', async t => {
  const noop = () => {}
  const settings = {}
  const state = createState({
    settings, runtime: { setSnapshot: noop, setConditions: noop },
    layout: noop, resolveFlip: noop, applyOpacity: noop, repositionForAnchor: noop,
    isBubbleShown: () => false, saveSettings: noop, scheduleStartup: noop,
  })
  const old = globalThis.fetch
  t.after(() => { globalThis.fetch = old })
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ settings: { workSchedule: weekly() } }) })
  state.loadHostConfig()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(settings.workSchedule, weekly())
  const updated = weekly()
  updated.days[3][1].end = '17:15'
  state.applyState({ config: { workSchedule: updated } })
  state.applyState({ config: { lowThreshold: 10 } })
  assert.deepEqual(settings.workSchedule, updated)
})

function editorFixture() {
  const settings = { offwork: '18:15' }
  const hooks = []
  let cursor
  const Editor = makeScheduleEditor({
    useState(init) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = typeof init === 'function' ? init() : init
      return [hooks[i], v => { hooks[i] = v }]
    },
    createElement(type, props, ...children) { return { type, props, children } },
  })
  function find(type, label) {
    cursor = 0
    const tree = Editor({ settings, patch: next => Object.assign(settings, next) })
    function walk(node) {
      if (!node?.type) return
      if (node.type === type && (node.props?.['aria-label'] === label || node.children.includes(label))) return node
      return node.children.flat().map(walk).find(Boolean)
    }
    return walk(tree)
  }
  const click = label => find('button', label).props.onClick()
  const change = (label, value) => find('select', label).props.onChange({ target: { value } })
  return { settings, find, click, change }
}

test('统一下班时间、每周起止时间和气泡始终按 24 小时制显示', () => {
  const { settings, find, click, change } = editorFixture()
  const values = label => find('select', label).children.flat().map(option => option.props.value)
  assert.deepEqual(values('每天的下班时间小时'), Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')))
  assert.equal(values('每天的下班时间分钟').length, 60)
  change('每天的下班时间小时', '00')
  assert.equal(settings.offwork, '00:15')
  change('每天的下班时间小时', '23')
  change('每天的下班时间分钟', '59')
  assert.equal(settings.offwork, '23:59')
  click('按星期设置')
  click('周一')
  assert.equal(find('select', '下午结束小时').props.value, '23')
  assert.equal(find('select', '晚上开始小时').props.disabled, true)
  change('上午开始小时', '00')
  assert.equal(settings.workSchedule.days[0][0].start, '00:00')
  for (const hour of [0, 12, 18, 23]) {
    assert.equal(clockInfo(at(0, hour, 5), settings.offwork, settings.workSchedule).time, String(hour).padStart(2, '0') + ':05')
  }
})

test('设置页按星期编辑、拦截重叠并仅复制到选中日期', () => {
  const { settings, find, click, change } = editorFixture()
  click('按星期设置')
  click('周三')
  change('下午开始小时', '11')
  change('下午开始分钟', '15')
  assert.equal(settings.workSchedule.days[2][1].start, '14:00')
  assert.ok(find('button', '复制到其他天').props.disabled)
  change('下午开始小时', '13')
  click('复制到其他天')
  find('label', '周五').children[0].props.onChange({ target: { checked: true } })
  click('确认复制')
  const days = settings.workSchedule.days
  assert.equal(days[2][1].start, '13:15')
  assert.deepEqual(days[4], days[2])
  assert.notEqual(days[4][1], days[2][1])
  assert.equal(days[3][1].start, '14:00')
  click('每天相同')
  assert.equal(settings.offwork, '18:15')
  assert.equal(settings.workSchedule.enabled, false)
})
