import { SIZE_MIN, SIZE_MAX, BUBBLE_FONT_SIZE_MIN, BUBBLE_FONT_SIZE_MAX, SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX } from '../core/env.js'
import { BUBBLE_FONT_SIZE_PRESETS } from '../shared/protocol.js'
import { createPlateSettings } from './plate-settings.js'
import { addPomodoroControls, addAlertControls } from './pomodoro-panel.js'
import { el, button, controls, panelStyle } from './panel-controls.js'

const icons = {
  time: 'M9 2h6m-3 0v3m7 1 1.5-1.5M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 8v5l3 2',
  alarm: 'M5 11a7 7 0 1 1 14 0l2 6H3l2-6M10 20q2 3 4 0M12 4V2',
  plate: 'M3 5h18v13H3zM7 14v-3m5 3V8m5 6v-1M9 21h6',
  look: 'M4 3h16v13H9l-5 5zM8 9h8m-8 3h5',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
}

// 两栏都能放下时优先靠右展开，边缘处将整组移入窗口。窄屏改为单页切换。
export function menuLayout(x, y, size, home, detail, width, height) {
  const gap = 8
  const clamp = (n, max) => Math.max(gap, Math.min(Math.round(n), max - gap))
  let left = clamp(x + (size.w - home.w) / 2, width - home.w)
  let top = y - home.h - gap
  if (top < gap) top = y + size.h + gap
  top = clamp(top, height - home.h)
  const single = !!detail && width < home.w + detail.w + gap * 3
  let sideLeft = left
  if (detail && !single) {
    const roomRight = left + home.w + detail.w + 2 * gap <= width
    const roomLeft = left >= detail.w + gap * 2
    if (roomRight || (!roomLeft && x + size.w / 2 < width / 2)) {
      left = Math.min(left, width - detail.w - home.w - gap * 2)
      sideLeft = left + home.w + gap
    } else {
      left = Math.max(left, detail.w + gap * 2)
      sideLeft = left - detail.w - gap
    }
  } else if (single) sideLeft = clamp(x + (size.w - detail.w) / 2, width - detail.w)
  return { left, top, single, sideLeft, sideTop: clamp(top, height - (detail?.h || 0)) }
}

export function createPanel(deps) {
  const { settings, pomodoro, alerts } = deps
  const syncs = []
  let home, detail, heading, backButton, current, metrics, updatePomodoro
  let resizeObserver, picker
  let appearanceDirty = false
  const isOpen = () => !!home && !home.hidden
  function sync() {
    for (const fn of syncs) fn()
    if (updatePomodoro) updatePomodoro(pomodoro.snapshot())
  }

  function reposition() {
    if (!isOpen() || !deps.pet.pos) return
    const measure = node => ({ w: node.offsetWidth, h: node.offsetHeight })
    const { x, y } = deps.pet.pos
    const pos = menuLayout(x, y, deps.size(), measure(home), current && measure(detail), window.innerWidth, window.innerHeight)
    home.style.left = pos.left + 'px'
    home.style.top = pos.top + 'px'
    home.style.visibility = pos.single ? 'hidden' : ''
    detail.style.left = pos.sideLeft + 'px'
    detail.style.top = pos.sideTop + 'px'
  }

  function select(item) {
    if (current) {
      picker.open = false
      current.body.hidden = true
      current.trigger.setAttribute('aria-expanded', 'false')
    }
    current = item
    detail.hidden = !item
    if (item) {
      item.trigger.setAttribute('aria-expanded', 'true')
      heading.textContent = item.title
      item.body.hidden = false
      detail.scrollTop = 0
      sync()
      reposition()
      backButton.focus({ preventScroll: true })
    } else reposition()
  }

  function back() {
    if (!current) return close()
    const trigger = current.trigger
    select(null)
    trigger.focus({ preventScroll: true })
  }

  function close() {
    if (!home) return
    home.hidden = true
    select(null)
  }

  function build() {
    home = el(document.body, 'section', 'cl-menu')
    home.id = 'dsh-closure-pet-settings'
    home.setAttribute('aria-label', '桌宠设置')
    home.hidden = true
    el(home, 'style', '', panelStyle)
    detail = el(document.body, 'section', 'cl-menu cm-detail')
    detail.id = 'dsh-closure-pet-panel'
    detail.hidden = true
    const header = el(detail, 'div', 'cm-line cm-header')
    heading = el(header, 'strong')
    heading.id = 'dsh-closure-pet-panel-title'
    detail.setAttribute('aria-labelledby', heading.id)
    backButton = button(header, '返回', back)
    const quick = el(home, 'div')
    const nav = el(home, 'div')
    function page(id, title, summary) {
      const body = el(detail, 'div')
      body.hidden = true
      body.id = 'dsh-closure-pet-menu-' + id
      const trigger = button(nav, '', () => current?.body === body ? back() : select({ body, title, trigger }), 'cm-nav')
      trigger.setAttribute('aria-label', title)
      trigger.setAttribute('aria-controls', body.id)
      trigger.setAttribute('aria-expanded', 'false')
      trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[id] + '"/></svg>'
      el(trigger, 'span', '', title)
      const status = el(trigger, 'small')
      syncs.push(() => { status.textContent = summary() })
      return body
    }

    if (pomodoro) {
      const time = page('time', '计时时长', () => Object.values(pomodoro.snapshot().durations).join(' / ') + ' 分')
      updatePomodoro = addPomodoroControls(quick, time, deps, sync)
      const alarm = page('alarm', '到点提醒', () => {
        const count = alerts.activeCount()
        return count ? count + ' 项开启' : '已关闭'
      })
      addAlertControls(alarm, deps, syncs, sync, close)
      window.speechSynthesis?.addEventListener('voiceschanged', sync)
    }

    function previewSound() {
      if (settings.sound) { deps.audioEnsure(); deps.loadSounds(); deps.playSound('click') }
    }
    function writeSetting(key, value, immediate = true) {
      // 用户修改日常声音或气泡时，保留原来的番茄钟偏好。
      if (key === 'sound' || key === 'volume' || key === 'bubble') {
        const pref = key === 'sound' ? 'bell' : key
        alerts?.set(pref, alerts.options()[pref])
      }
      settings[key] = value
      deps.saveSettings(immediate)
      if (key === 'mirror') deps.resolveFlip()
      if (key === 'size') { deps.layout(); deps.repositionForAnchor() }
      if (key === 'opacity') deps.applyOpacity()
      if (key.startsWith('bubble')) {
        if (settings.bubble) deps.refreshBubble()
        else deps.hideBubble()
      }
      if (key === 'sound') previewSound()
      if (key === 'bubbleFontSize') appearanceDirty = true
      if (['plate', 'schedulePlate', 'pomodoroPlate', 'platePosition', 'platePositionLocked'].includes(key)) deps.applyPlate()
      sync()
    }
    const ui = controls(() => settings, writeSetting, syncs)
    const plate = page('plate', '挂牌显示', () => {
      const count = [settings.schedulePlate, settings.pomodoroPlate, settings.plate].filter(Boolean).length
      return count ? (settings.platePosition === 'top' ? '上方' : '下方') + ' · ' + count + ' 项' : '已关闭'
    })
    const items = el(plate, 'div', 'cm-group')
    ui.toggle(items, '日程挂牌', 'schedulePlate')
    ui.toggle(items, '番茄钟挂牌', 'pomodoroPlate')
    ui.toggle(items, '硬件挂牌', 'plate')
    ui.segment(plate, '挂牌位置', 'platePosition', [['bottom', '下方'], ['top', '上方']])
    ui.toggle(plate, '固定挂牌位置', 'platePositionLocked')
    picker = el(plate, 'details')
    el(picker, 'summary', '', '选择硬件指标')
    const grid = el(picker, 'div')
    grid.id = 'dsh-closure-pet-plate-settings'
    metrics = createPlateSettings(grid, settings, () => {
      deps.saveSettings(false)
      deps.applyPlate()
    }, deps.readPlateSample, deps.getPlateSample, reposition)
    picker.addEventListener('toggle', () => {
      grid.hidden = !picker.open
      if (picker.open) metrics.open()
      reposition()
    })
    const look = page('look', '外观与气泡', () => Math.round(settings.size * 100) + '%')
    ui.segment(look, '镜像', 'mirror', [['auto', '自动'], ['always', '始终'], ['never', '不镜像']])
    ui.range(look, '大小', 'size', SIZE_MIN, SIZE_MAX)
    ui.range(look, '透明度', 'opacity', 0.3, 1)
    ui.range(look, '吸附强度', 'snapStrength', SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX, 5)
    const bubble = el(look, 'div', 'cm-group')
    ui.toggle(bubble, '日常气泡', 'bubble')
    ui.segment(bubble, '气泡内容', 'bubbleClock', [[true, '日程'], [false, '账单']])
    const fontSlider = ui.range(bubble, '气泡字号', 'bubbleFontSize', BUBBLE_FONT_SIZE_MIN, BUBBLE_FONT_SIZE_MAX, 1)
    syncs.push(() => fontSlider.setAttribute('aria-valuetext', settings.bubbleFontSize + '%'))
    const levels = el(bubble, 'div', 'cm-line cm-row')
    el(levels, 'span', '', '字号挡位')
    const presets = el(levels, 'div', 'cm-seg')
    for (const preset of BUBBLE_FONT_SIZE_PRESETS) {
      const b = button(presets, preset.label, () => writeSetting('bubbleFontSize', preset.value))
      b.dataset.value = String(preset.value)
      b.setAttribute('aria-label', '气泡字号：' + preset.label + '（' + preset.value + '%）')
      syncs.push(() => b.setAttribute('aria-pressed', String(settings.bubbleFontSize === preset.value)))
    }
    el(bubble, 'div', 'cm-note', '小 50% · 中 75% · 大 100%（默认上限），可逐 % 连续调整。气泡宽高、行距与内边距自动缩放，文字完整换行。')
    ui.toggle(bubble, '分级字体', 'bubbleTiers')

    const sound = page('sound', '声音与语音', () => [settings.sound && '音效', settings.voice && '语音'].filter(Boolean).join(' · ') || '已关闭')
    const effects = el(sound, 'div', 'cm-group')
    ui.toggle(effects, '音效', 'sound')
    ui.range(effects, '音效音量', 'volume').addEventListener('change', previewSound)
    const voice = el(sound, 'div', 'cm-group')
    ui.toggle(voice, '角色语音', 'voice')
    ui.segment(voice, '语音语言', 'voiceLang', [['zh', '中文'], ['ja', '日语']])
    ui.range(voice, '语音音量', 'voiceVolume')
    el(sound, 'div', 'cm-note', '番茄钟铃声和播报请在「到点提醒」中设置。')
    const footer = el(home, 'div', 'cm-actions cm-footer')
    button(footer, '重置位置', () => { deps.resetPosition(); reposition() })
    button(footer, '完成', () => {
      close()
      if (appearanceDirty) deps.previewBubble?.()
      appearanceDirty = false
    }, 'cm-primary')
    resizeObserver = new ResizeObserver(reposition)
    resizeObserver.observe(home)
    resizeObserver.observe(detail)
  }

  function open() {
    if (!home) build()
    home.hidden = false
    sync()
    reposition()
  }

  return {
    open, close, back, isOpen, reposition, syncFromSettings: sync,
    contains: target => !!(target && isOpen() && (home.contains(target) || detail.contains(target))),
    updatePomodoro: view => updatePomodoro?.(view),
    updatePlateMetrics: sample => { if (picker?.open && isOpen()) metrics.update(sample) },
    dispose() {
      resizeObserver?.disconnect()
      window.speechSynthesis?.removeEventListener('voiceschanged', sync)
      home?.remove()
      detail?.remove()
      home = detail = null
    },
  }
}
