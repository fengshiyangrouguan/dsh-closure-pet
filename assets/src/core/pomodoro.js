// 使用绝对截止时间。后台节流、系统休眠和页面刷新都不会延长一轮。
const KEY = 'dshcl-pomodoro-v1'
const DEFAULTS = { focus: 25, short: 5, long: 15 }
export const PHASES = { focus: '专注', short: '短休', long: '长休' }

function dayKey(ms) {
  return new Date(ms).toDateString()
}

function restore(raw) {
  const durations = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    const n = raw?.durations?.[key]
    if (Number.isInteger(n) && n >= 1 && n <= 120) durations[key] = n
  }
  const phase = Object.hasOwn(PHASES, raw?.phase) ? raw.phase : 'focus'
  const length = durations[phase] * 60000
  const until = Number.isSafeInteger(raw?.until) && raw.until > 0 ? raw.until : 0
  const paused = Number.isInteger(raw?.paused) && raw.paused > 0 && raw.paused <= length ? raw.paused : 0
  return {
    durations, phase, until, paused: until ? 0 : paused,
    completed: Number.isSafeInteger(raw?.completed) && raw.completed >= 0 ? raw.completed : 0,
    day: typeof raw?.day === 'string' ? raw.day : '',
  }
}

export function createPomodoro({ alarm, render, now = Date.now }) {
  let raw
  try { raw = JSON.parse(localStorage.getItem(KEY)) } catch {}
  const state = restore(raw)
  let timer = 0

  function snapshot() {
    const time = now()
    const duration = state.durations[state.phase] * 60000
    const left = state.until ? Math.max(0, state.until - time) : state.paused || duration
    const seconds = Math.ceil(left / 1000)
    const text = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
    const active = !!(state.until || state.paused)
    const label = PHASES[state.phase] + (state.paused ? '暂停' : '')
    return {
      phase: state.phase, text, label, active, running: !!state.until,
      durations: { ...state.durations }, progress: Math.max(0, 1 - left / duration),
      today: state.day === dayKey(time) ? state.completed : 0,
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  }

  function stopTicker() {
    clearInterval(timer)
    timer = 0
  }

  function tick() {
    const time = now()
    let due = false
    if (state.until && time >= state.until) {
      if (state.phase === 'focus') {
        const day = dayKey(state.until)
        state.completed = state.day === day ? state.completed + 1 : 1
        state.day = day
        state.phase = state.completed % 4 ? 'short' : 'long'
        const minutes = state.durations[state.phase]
        state.until += minutes * 60000
        due = true
      }
      // 跨过整个休息段时只提醒一次，下一轮需手动开始。
      if (time >= state.until) {
        state.phase = 'focus'
        due = time - state.until < 60000
        state.until = 0
      }
      save()
    }
    if (state.until && !timer) timer = setInterval(tick, 1000)
    if (!state.until && timer) stopTicker()
    const view = snapshot()
    render(view)
    if (due) alarm(view)
  }

  function toggle() {
    const time = now()
    if (state.until && time >= state.until) return tick()
    if (state.until) {
      state.paused = state.until - time
      state.until = 0
    } else {
      state.until = time + (state.paused || state.durations[state.phase] * 60000)
      state.paused = 0
    }
    save()
    tick()
  }

  function reset() {
    state.phase = 'focus'
    state.until = state.paused = 0
    save()
    tick()
  }

  function configure(key, minutes) {
    if (state.until || state.paused || !Object.hasOwn(DEFAULTS, key)) return
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) return
    state.durations[key] = minutes
    save()
    tick()
  }

  return { snapshot, tick, toggle, reset, configure, dispose: stopTicker }
}
