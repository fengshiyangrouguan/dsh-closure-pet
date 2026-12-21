// dsh-closure-pet — 日程、番茄钟和硬件共用一块挂牌
//
// CPU / 内存 / GPU 读数来自 GET /dsh-closure/hardware。
// 挂在桌宠上方或下方（设置里可选，默认下方），页面隐藏、屏保亮板或开关关闭时停采样。

import { HARDWARE_PATH } from '../shared/protocol.js'
import { createTimePlate } from './time-plate.js'
import {
  buildSegments, normalizeScheme,
  PLATE_MAX_ROW_WIDTH, PLATE_LINE_HEIGHT, PLATE_PADDING_Y, PLATE_PADDING_X,
  PLATE_GROUP_GAP, PLATE_SEGMENT_GAP, PLATE_DOT_SIZE, PLATE_FONT_SIZE,
} from './plate-format.js'

var POLL_MS = 2000
var FETCH_TIMEOUT_MS = 2500
var GAP = 8
var CHAMFER = 5

var PALETTES = {
  dark: {
    surface: '#24112f', border: '#7a3fa0', drop: '#0b0610',
    text: '#f4e7c3', cpu: '#b98cff', gpu: '#ff6b7a', mem: '#ffd166',
    ok: '#7ee787', warn: '#ffd166', error: '#ff5d73', idle: '#8e7aa6',
  },
  light: {
    surface: '#ffffff', border: '#a77bd0', drop: '#d9c2f0',
    text: '#2d1b3d', cpu: '#6d3b9e', gpu: '#b23a48', mem: '#8a6400',
    ok: '#2f8f5b', warn: '#b7791f', error: '#b23a48', idle: '#9a86b8',
  },
}

function detectScheme() {
  try {
    var root = document.documentElement
    var scheme = normalizeScheme(root.style && root.style.colorScheme)
    if (scheme) return scheme
    scheme = normalizeScheme(root.getAttribute('data-theme') || root.getAttribute('data-color-scheme'))
    if (scheme) return scheme
    try {
      scheme = normalizeScheme(window.getComputedStyle(root).colorScheme)
      if (scheme) return scheme
    } catch (err) {}
    if (root.classList) {
      if (root.classList.contains('dark')) return 'dark'
      if (root.classList.contains('light')) return 'light'
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
  } catch (err) {}
  return 'light'
}

export function createPlate(deps) {
  var settings = deps.settings
  var pet = deps.pet
  var size = deps.size
  var host = deps.host
  var container = deps.container

  var el = null
  var boxEl = null
  var surface = null
  var timePlate = null
  var clockTimer = 0
  var above = false
  var rowEl = null
  var segNodes = {}
  var timer = 0
  var running = false
  var inflight = null
  var lastSample = null
  var lastError = null
  var lastPos = null
  var theme = detectScheme()
  var palette = PALETTES[theme]
  var mediaQuery = null
  var themeObserver = null

  function createSeg() {
    var wrap = document.createElement('span')
    wrap.style.cssText = 'display:inline-flex;flex:0 0 auto;max-width:100%;align-items:center;gap:' + PLATE_SEGMENT_GAP + 'px'
    var dot = document.createElement('span')
    dot.style.cssText = [
      'display:inline-block',
      'width:' + PLATE_DOT_SIZE + 'px',
      'height:' + PLATE_DOT_SIZE + 'px',
      'flex:0 0 auto',
      'background:' + palette.idle,
    ].join(';')
    var text = document.createElement('span')
    text.style.cssText = 'color:' + palette.text + ';min-width:0;overflow-wrap:anywhere'
    wrap.appendChild(dot)
    wrap.appendChild(text)
    return { wrap: wrap, dot: dot, text: text }
  }

  function ensure() {
    if (el) return
    el = document.createElement('div')
    el.id = 'dsh-closure-pet-plate'
    el.setAttribute('data-cl-pet-plate', '')
    el.setAttribute('role', 'group')
    el.setAttribute('aria-label', '桌宠挂牌')
    el.setAttribute('data-cl-pet-plate-scheme', theme)
    el.style.cssText = [
      'position:fixed', 'left:0', 'top:0', 'display:none',
      'z-index:2147482001',
      'pointer-events:none', 'user-select:none',
      'width:max-content',
      'max-width:min(' + PLATE_MAX_ROW_WIDTH + 'px,calc(100vw - 16px))',
      'font-family:ui-monospace,"Cascadia Mono",Consolas,"Microsoft YaHei UI",monospace',
      'font-size:' + PLATE_FONT_SIZE + 'px',
      'line-height:' + PLATE_LINE_HEIGHT + 'px',
      'font-variant-numeric:tabular-nums',
      'letter-spacing:0',
      'image-rendering:pixelated',
    ].join(';')
    boxEl = document.createElement('div')
    boxEl.style.cssText = [
      'padding:2px',
      'border-radius:0',
      'clip-path:polygon(' + CHAMFER + 'px 0,calc(100% - ' + CHAMFER + 'px) 0,100% ' + CHAMFER + 'px,100% calc(100% - ' + CHAMFER + 'px),calc(100% - ' + CHAMFER + 'px) 100%,' + CHAMFER + 'px 100%,0 calc(100% - ' + CHAMFER + 'px),0 ' + CHAMFER + 'px)',
    ].join(';')
    surface = document.createElement('div')
    surface.style.cssText = 'clip-path:polygon(3px 0,calc(100% - 3px) 0,100% 3px,100% calc(100% - 3px),calc(100% - 3px) 100%,3px 100%,0 calc(100% - 3px),0 3px)'
    boxEl.appendChild(surface)
    rowEl = document.createElement('div')
    rowEl.style.cssText = [
      'display:flex', 'flex-wrap:wrap', 'align-items:center',
      'column-gap:' + PLATE_GROUP_GAP + 'px', 'row-gap:0px',
      'padding:' + PLATE_PADDING_Y + 'px ' + PLATE_PADDING_X + 'px',
    ].join(';')
    surface.appendChild(rowEl)
    el.appendChild(boxEl)
    ;(container || document.body).appendChild(el)
    applyPalette()
  }

  function applyPalette() {
    if (!el) return
    el.setAttribute('data-cl-pet-plate-scheme', theme)
    el.style.filter = 'drop-shadow(4px 4px 0 ' + palette.drop + ')'
    el.style.color = palette.text
    if (boxEl) boxEl.style.background = palette.border
    if (surface) surface.style.background = palette.surface
  }

  function syncTheme() {
    var next = detectScheme()
    if (next === theme) return
    theme = next
    palette = PALETTES[theme]
    applyPalette()
    if (isVisible() && el?.style.display === 'block') render(lastSample)
  }

  function render(sample) {
    if (!el) return
    var segments = shouldPoll() ? buildSegments(sample, settings.plateMetrics) : []
    var hasTime = settings.schedulePlate || settings.pomodoroPlate
    if (hasTime && !timePlate) {
      timePlate = createTimePlate(surface, deps.togglePomodoro)
    }
    if (timePlate) timePlate.sync(settings, deps.pomodoro, palette.surface, segments.length > 0)
    rowEl.style.display = segments.length ? 'flex' : 'none'
    rowEl.style.justifyContent = hasTime ? 'center' : ''
    el.style.display = hasTime || segments.length ? 'block' : 'none'
    var seen = {}
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i]
      seen[seg.key] = true
      var node = segNodes[seg.key]
      if (!node) {
        node = createSeg()
        segNodes[seg.key] = node
        rowEl.appendChild(node.wrap)
      }
      if (rowEl.childNodes[i] !== node.wrap) rowEl.insertBefore(node.wrap, rowEl.childNodes[i] || null)
      node.dot.style.background = palette[seg.level] || palette.idle
      node.text.style.color = palette[seg.tone] || palette.text
      node.text.textContent = seg.text
    }
    Object.keys(segNodes).forEach(function (key) {
      if (seen[key]) return
      var stale = segNodes[key]
      if (stale.wrap.parentNode) stale.wrap.parentNode.removeChild(stale.wrap)
      delete segNodes[key]
    })
    refreshPosition()
  }

  function verticalClearance() {
    if (settings.platePositionLocked !== true || !el || el.style.display !== 'block') return 0
    return el.offsetHeight ? el.offsetHeight + GAP : 0
  }

  function occupiedHeight(side) {
    if (!el || el.style.display !== 'block' || (side === 'top') !== above) return 0
    return el.offsetHeight + GAP + 6
  }

  function refreshPosition() {
    if (verticalClearance()) deps.constrainPet()
    position()
  }

  function position() {
    if (!el || !pet.pos || !size) return
    var s = size()
    var w = el.offsetWidth || 0
    var h = el.offsetHeight || 0
    if (!w || !h) return

    var wantsTop = settings.platePosition === 'top'
    var left = pet.pos.x + s.w / 2 - w / 2
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
    var top = wantsTop ? -h - GAP : s.h + GAP
    if (el.parentNode === host) {
      left -= Math.round(pet.pos.x)
    } else {
      top += pet.pos.y
      if (wantsTop && top < 8) top = pet.pos.y + s.h + GAP
      if (!wantsTop && top + h > window.innerHeight - 8) top = pet.pos.y - h - GAP
      top = Math.max(8, Math.min(top, window.innerHeight - h - 8))
    }
    above = el.parentNode === host ? wantsTop : top < pet.pos.y
    var next = { left: Math.round(left), top: Math.round(top) }
    if (lastPos && lastPos.left === next.left && lastPos.top === next.top) return
    lastPos = next
    el.style.left = next.left + 'px'
    el.style.top = next.top + 'px'
  }

  function isVisible() {
    if (!running) return false
    if (document.hidden) return false
    try { if (document.documentElement.hasAttribute('data-dsh-idle-crt')) return false } catch (err) {}
    return true
  }

  function shouldPoll() {
    return settings.plate === true && settings.plateMetrics?.length !== 0 && isVisible()
  }

  function show() {
    ensure()
    var locked = settings.platePositionLocked === true
    var parent = locked ? host : (container || document.body)
    if (el.parentNode !== parent) {
      parent.appendChild(el)
      el.style.position = locked ? 'absolute' : 'fixed'
      lastPos = null
    }
    render(lastSample)
  }

  function hide() {
    if (!el) return
    el.style.display = 'none'
    lastPos = null
  }

  function abortInflight() {
    if (inflight) {
      try { inflight.controller?.abort() } catch (err) {}
      inflight = null
    }
  }

  function stopTimer() {
    if (timer) { clearInterval(timer); timer = 0 }
    if (clockTimer) { clearInterval(clockTimer); clockTimer = 0 }
  }

  function readSample() {
    if (inflight) return inflight.promise
    var controller = typeof AbortController === 'function' ? new AbortController() : null
    var request = { controller: controller, promise: null }
    inflight = request
    var timeout = controller ? setTimeout(function () { try { controller.abort() } catch (err) {} }, FETCH_TIMEOUT_MS) : 0
    request.promise = (async function () {
      try {
        var res = await fetch(HARDWARE_PATH, { cache: 'no-store', signal: controller?.signal })
        if (!res || !res.ok) throw new Error('HTTP ' + ((res && res.status) || 0))
        var data = await res.json()
        if (!data || data.ok !== true) throw new Error('bad payload')
        if (inflight !== request) return null
        lastSample = data
        lastError = null
        if (shouldPoll()) render(data)
        deps.onSample?.(data)
        return data
      } catch (err) {
        if (inflight === request) lastError = String((err && err.message) || err)
        return null
      } finally {
        if (timeout) clearTimeout(timeout)
        if (inflight === request) inflight = null
      }
    })()
    return request.promise
  }

  function poll() {
    if (shouldPoll()) readSample()
  }

  function sync() {
    const hardware = shouldPoll()
    if (!isVisible() || !(hardware || settings.schedulePlate || settings.pomodoroPlate)) {
      abortInflight()
      stopTimer()
      hide()
      return
    }
    show()
    if (settings.schedulePlate && !clockTimer) {
      clockTimer = setInterval(() => timePlate.updateSchedule(settings), 1000)
    } else if (!settings.schedulePlate && clockTimer) {
      clearInterval(clockTimer)
      clockTimer = 0
    }
    if (!hardware) {
      abortInflight()
      clearInterval(timer)
      timer = 0
    } else if (!timer) {
      timer = setInterval(poll, POLL_MS)
      poll()
    }
  }

  function watchTheme() {
    if (!mediaQuery) {
      try {
        mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
        if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', syncTheme)
        else if (mediaQuery.addListener) mediaQuery.addListener(syncTheme)
      } catch (err) { mediaQuery = null }
    }
    if (!themeObserver) {
      try {
        themeObserver = new MutationObserver(function (changes) {
          if (changes.some(change => change.attributeName === 'data-dsh-idle-crt')) sync()
          syncTheme()
        })
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['style', 'class', 'data-theme', 'data-color-scheme', 'data-ds-theme-source', 'data-dsh-idle-crt'],
        })
      } catch (err) { themeObserver = null }
    }
  }

  function unwatchTheme() {
    try {
      if (mediaQuery) {
        if (mediaQuery.removeEventListener) mediaQuery.removeEventListener('change', syncTheme)
        else if (mediaQuery.removeListener) mediaQuery.removeListener(syncTheme)
      }
    } catch (err) {}
    mediaQuery = null
    try { if (themeObserver) themeObserver.disconnect() } catch (err) {}
    themeObserver = null
  }

  function start() {
    running = true
    watchTheme()
    syncTheme()
    sync()
  }

  function pause() {
    running = false
    abortInflight()
    stopTimer()
    hide()
  }

  function resume() {
    running = true
    watchTheme()
    syncTheme()
    sync()
  }

  function follow() {
    if (el && el.style.display === 'block') position()
  }

  function applySettings() {
    if (running) sync()
  }

  function dispose() {
    abortInflight()
    stopTimer()
    unwatchTheme()
    running = false
    if (el && el.parentNode) el.parentNode.removeChild(el)
    el = null
    boxEl = null
    surface = null
    timePlate = null
    rowEl = null
    segNodes = {}
    lastSample = null
    lastPos = null
  }

  function debug() {
    return {
      active: !!(el && el.style.display === 'block'),
      enabled: !!(settings.plate || settings.schedulePlate || settings.pomodoroPlate),
      position: settings.platePosition || 'bottom',
      positionLocked: settings.platePositionLocked === true,
      theme: theme,
      running: running,
      lastError: lastError,
      sample: lastSample,
    }
  }

  return {
    start: start,
    pause: pause,
    resume: resume,
    follow: follow,
    verticalClearance: verticalClearance,
    occupiedHeight: occupiedHeight,
    updatePomodoro(view) {
      if (timePlate && settings.pomodoroPlate && isVisible()) timePlate.updateTimer(view)
    },
    applySettings: applySettings,
    dispose: dispose,
    debug: debug,
    readSample: readSample,
    getSample: function () { return lastSample },
  }
}
