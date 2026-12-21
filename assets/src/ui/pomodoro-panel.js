import { PHASES } from '../core/pomodoro.js'
import { el, row, button, controls } from './panel-controls.js'

export function addPomodoroControls(home, durations, deps, sync) {
  const timer = deps.pomodoro
  const card = el(home, 'div', 'cm-card')
  const top = el(card, 'div', 'cm-line')
  el(top, 'strong', '', '番茄钟')
  const stats = el(top, 'span', 'cm-muted')
  const line = el(card, 'div', 'cm-line')
  const clock = el(line, 'b')
  const stage = el(line, 'strong')
  const fill = el(el(card, 'div', 'cm-progress'), 'div')
  const actions = el(card, 'div', 'cm-actions')
  const primary = button(actions, '', deps.togglePomodoro, 'cm-primary')
  const reset = button(actions, '', () => { deps.alerts.clear(); timer.reset() })

  const fields = el(durations, 'div', 'cm-group')
  const inputs = []
  for (const [key, title] of Object.entries(PHASES)) {
    const field = el(row(fields, title + ' / 分钟'), 'div', 'cm-time')
    function set(minutes) {
      timer.configure(key, minutes)
      input.value = timer.snapshot().durations[key]
      sync()
    }
    const less = button(field, '−', () => set(input.valueAsNumber - 1))
    const input = el(field, 'input')
    Object.assign(input, { type: 'number', min: 1, max: 120 })
    const more = button(field, '+', () => set(input.valueAsNumber + 1))
    less.setAttribute('aria-label', '减少' + title + '时长')
    input.setAttribute('aria-label', title + '分钟')
    more.setAttribute('aria-label', '增加' + title + '时长')
    input.addEventListener('change', () => set(input.valueAsNumber))
    inputs.push(view => {
      const value = view.durations[key]
      if (input !== document.activeElement || view.active) input.value = value
      input.disabled = view.active
      less.disabled = view.active || value <= 1
      more.disabled = view.active || value >= 120
    })
  }
  const hint = el(durations, 'div', 'cm-note')
  el(durations, 'div', 'cm-note', '每完成 4 轮专注，自动进入一次长休。休息结束后，手动开始下一轮。')

  return view => {
    card.toggleAttribute('data-break', view.phase !== 'focus')
    clock.textContent = view.text
    stage.textContent = view.active ? view.label : '待开始'
    stats.textContent = '今日 ' + view.today + ' 轮'
    fill.style.width = view.progress * 100 + '%'
    primary.textContent = view.running ? '暂停' : view.active ? '继续' : '开始专注'
    reset.textContent = view.phase === 'focus' ? '重置' : '跳过休息'
    reset.disabled = !view.active
    hint.textContent = view.active ? '计时中，重置或结束本轮后可修改时长。' : '可设置 1–120 分钟。'
    inputs.forEach(sync => sync(view))
  }
}

export function addAlertControls(parent, deps, syncs, sync, close) {
  const alerts = deps.alerts
  const ui = controls(alerts.options, async (key, value) => {
    if (key === 'notify' && value) await alerts.enableNotifications()
    else alerts.set(key, value)
    sync()
  }, syncs)
  const visual = el(parent, 'div', 'cm-group')
  ui.toggle(visual, '庆祝动作', 'motion')
  ui.toggle(visual, '番茄钟气泡', 'bubble')
  const confirm = ui.toggle(visual, '点击确认后收起', 'confirm')
  const sound = el(parent, 'div', 'cm-group')
  ui.toggle(sound, '到点铃声', 'bell')
  const bell = el(sound, 'div')
  ui.range(bell, '铃声音量', 'volume')
  ui.segment(bell, '响铃次数', 'repeats', [1, 2, 3].map(n => [n, n + ' 次']))
  const system = el(parent, 'div', 'cm-group')
  const speech = ui.toggle(system, '中文语音播报', 'speech')
  const voiceHint = el(system, 'div', 'cm-note')
  const notify = ui.toggle(system, '系统通知', 'notify')
  const permissionHint = el(system, 'div', 'cm-note')
  const preview = button(el(parent, 'div', 'cm-actions'), '预览专注结束', () => {
    deps.audioEnsure()
    close()
    const durations = deps.pomodoro.snapshot().durations
    alerts.trigger({ phase: 'short', label: PHASES.short, durations })
  }, 'cm-primary')
  syncs.push(() => {
    const opts = alerts.options()
    confirm.parentNode.hidden = !opts.bubble
    bell.hidden = !opts.bell
    speech.disabled = !alerts.chineseVoice()
    if (speech.disabled) speech.setAttribute('aria-pressed', 'false')
    voiceHint.textContent = speech.disabled ? '未找到本机普通话语音。' : '使用系统语音，音量跟随「声音与语音」。'
    const permission = alerts.permission()
    notify.disabled = permission === 'unsupported' || permission === 'denied'
    if (permission !== 'granted') notify.setAttribute('aria-pressed', 'false')
    permissionHint.textContent = permission === 'denied' ? '通知已被阻止，请在浏览器中允许通知。'
      : permission === 'unsupported' ? '当前环境不支持系统通知。' : ''
    permissionHint.hidden = !permissionHint.textContent
    preview.disabled = !alerts.activeCount()
  })
}
