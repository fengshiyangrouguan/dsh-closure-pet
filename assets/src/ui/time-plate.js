import { clockInfo, pad2 } from './clocktext.js'

export function scheduleReadout(settings, date) {
  const info = clockInfo(date, settings.offwork, settings.workSchedule)
  if (!info.target) return { label: '今日日程', target: '', text: info.offwork ? '已下班' : '休息日' }
  const seconds = info.remaining * 60 - date.getSeconds()
  return {
    label: info.label, target: info.target,
    text: [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad2).join(':'),
  }
}

// 挂牌只让播放按钮接收鼠标，读数和图标均可穿透。表盘外圈表示本轮进度。
const markup = `
<style>
.cl-timers {
  --mint:#71e6d3; --coral:#ff929c; --ink:#f9f5ff; --sub:#cbbadd; --line:#ffffff25;
  display:flex; flex-wrap:wrap; width:238px; max-width:100%; min-width:100%;
  font:11px/14px "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;
  color:var(--ink); font-variant-numeric:tabular-nums;
}
[data-cl-pet-plate-scheme=light] .cl-timers {
  --mint:#00776a; --coral:#bd3651; --ink:#291f3d; --sub:#716682; --line:#612f8f29;
}
.cl-timers[data-solo] { width:130px }
.cl-timers .ct-part {
  flex:1 0 106px; box-sizing:border-box; position:relative; padding:7px 10px 6px;
  display:grid; align-content:center; gap:2px; min-width:0; color:var(--mint)
}
.cl-timers .ct-focus { color:var(--coral) }
.cl-timers .ct-focus[data-break] { color:var(--mint) }
.cl-timers .ct-part[hidden] { display:none }
.cl-timers:not([data-solo]) .ct-focus::before {
  content:""; position:absolute; left:0; top:9px; bottom:9px; width:1px; background:var(--line)
}
.cl-timers .ct-label { display:flex; align-items:center; gap:4px; font-weight:600; white-space:nowrap }
.cl-timers .ct-label[data-long] { font-size:10px; gap:2px }
.cl-timers .ct-label svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round }
.cl-timers .ct-target { margin-left:auto; font-size:10px; font-weight:500; color:var(--sub) }
.cl-timers .ct-value { font:600 18px/21px "Cascadia Mono",Consolas,monospace; color:var(--ink); white-space:nowrap }
.cl-timers .ct-value[data-rest] { font:600 14px/21px "Microsoft YaHei UI",system-ui,sans-serif }
.cl-timers .ct-control {
  position:absolute; top:50%; right:9px; transform:translateY(-50%); cursor:pointer; pointer-events:auto;
  padding:2px; border:0; border-radius:50%; width:27px; height:27px; box-sizing:border-box; color:inherit;
  background:conic-gradient(currentColor var(--progress),var(--line) 0); display:grid; place-items:stretch
}
.cl-timers .ct-control:hover { filter:brightness(1.18) }
.cl-timers .ct-control:focus-visible { outline:2px solid currentColor; outline-offset:1px }
.cl-timers .ct-control span { background:var(--surface); border-radius:50%; display:grid; place-items:center }
.cl-timers .ct-control span::after {
  content:""; width:0; height:0; margin-left:2px; border:5px solid transparent; border-left:8px solid currentColor; border-right:0
}
.cl-timers .ct-control[data-running] span::after {
  width:3px; height:9px; margin:0; border:0; border-inline:3px solid currentColor; box-sizing:content-box
}
</style>
<div class="ct-part ct-schedule">
  <div class="ct-label">
    <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M8 4v4l3 1.5"/></svg>
    <span></span><span class="ct-target"></span>
  </div>
  <div class="ct-value"></div>
</div>
<div class="ct-part ct-focus">
  <div class="ct-label">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 5C2 2 0 8 3 12c2 3 8 3 10 0 3-4 1-10-5-7ZM8 5V1m0 4L5 2m3 3 3-3"/></svg>
    <span></span>
  </div>
  <div class="ct-value"></div>
  <button type="button" class="ct-control"><span></span></button>
</div>`

export function createTimePlate(parent, toggle) {
  const el = document.createElement('div')
  el.className = 'cl-timers'
  el.innerHTML = markup
  parent.prepend(el)
  const schedule = el.querySelector('.ct-schedule')
  const focus = el.querySelector('.ct-focus')
  const label = schedule.querySelector('.ct-label span')
  const target = schedule.querySelector('.ct-target')
  const value = schedule.querySelector('.ct-value')
  const phase = focus.querySelector('.ct-label span')
  const digits = focus.querySelector('.ct-value')
  const control = focus.querySelector('button')
  control.addEventListener('click', toggle)

  function updateSchedule(settings) {
    const view = scheduleReadout(settings, new Date())
    if (label.textContent !== view.label) {
      label.textContent = view.label
      label.parentNode.toggleAttribute('data-long', view.label.length > 4)
    }
    if (target.textContent !== view.target) target.textContent = view.target
    if (value.textContent !== view.text) value.textContent = view.text
    value.toggleAttribute('data-rest', !view.target)
  }

  function updateTimer(view) {
    if (focus.hidden || !view) return
    const name = view.active ? view.label : '番茄钟'
    const action = view.running ? '暂停' : view.active ? '继续' : '开始专注'
    if (phase.textContent !== name) phase.textContent = name
    if (digits.textContent !== view.text) digits.textContent = view.text
    focus.toggleAttribute('data-break', view.phase !== 'focus')
    control.toggleAttribute('data-running', view.running)
    control.style.setProperty('--progress', view.progress * 100 + '%')
    if (control.title !== action) {
      control.title = action
      control.setAttribute('aria-label', '番茄钟 · ' + action)
    }
  }

  function sync(settings, timer, surface, hardware) {
    schedule.hidden = !settings.schedulePlate
    focus.hidden = !settings.pomodoroPlate
    el.style.display = schedule.hidden && focus.hidden ? 'none' : 'flex'
    el.style.setProperty('--surface', surface)
    el.style.borderBottom = hardware ? '1px solid var(--line)' : ''
    el.toggleAttribute('data-solo', schedule.hidden || focus.hidden)
    if (!schedule.hidden) updateSchedule(settings)
    if (!focus.hidden) updateTimer(timer.snapshot())
  }
  return { sync, updateSchedule, updateTimer }
}
