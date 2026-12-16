// 独立桌面副窗引导（Electron renderer）。
// 不依赖 DSH 的 __ModuleLoader__ / slots / React，直接把桌宠挂到全屏透明窗里；
// 并通过 preload 暴露的桥，按鼠标是否悬停在桌宠/UI 上动态切换点击穿透。
import { startPet } from './main.js'

function boot() {
  var mount = document.createElement('div')
  mount.id = 'dsh-closure-pet-desktop-mount'
  document.body.appendChild(mount)

  try {
    startPet(mount, function () { return [] })
    window.__dshDesktopPet = { ok: true }
  } catch (err) {
    var pre = document.createElement('pre')
    pre.id = 'pet-boot-error'
    pre.textContent = String((err && err.stack) || err)
    document.body.appendChild(pre)
    return
  }

  var bridge = window.__petDesktop || null
  var lastIgnore = null
  function setIgnore(v) {
    if (v === lastIgnore) return
    lastIgnore = v
    try { if (bridge && bridge.setIgnore) bridge.setIgnore(v) } catch (e) {}
  }

  function overInteractive(x, y) {
    var api = window.__dshClosurePet
    if (api && typeof api.hitTest === 'function') {
      try { if (api.hitTest(x, y)) return true } catch (e) {}
    }
    var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : []
    for (var i = 0; i < stack.length; i++) {
      var el = stack[i]
      if (!el || !el.closest) continue
      if (el.closest('#dsh-closure-pet-settings, #dsh-closure-pet-bubble, #dsh-closure-pet-panel, button, input, label, select, textarea, a, canvas, video, [data-pet-interactive]')) return true
    }
    return false
  }

  var raf = 0
  var lastX = 0, lastY = 0, lastButtons = 0
  function evaluate() {
    raf = 0
    // 鼠标按住（拖拽/点击）期间保持窗口接收事件，避免快速移出角色时穿透打断拖拽。
    if (lastButtons > 0) { setIgnore(false); return }
    setIgnore(!overInteractive(lastX, lastY))
  }
  window.addEventListener('mousemove', function (e) {
    lastX = e.clientX; lastY = e.clientY; lastButtons = e.buttons || 0
    if (!raf) raf = requestAnimationFrame(evaluate)
  }, true)
  window.addEventListener('mousedown', function () { setIgnore(false) }, true)
  window.addEventListener('mouseup', function (e) {
    lastButtons = e.buttons || 0
    if (!raf) raf = requestAnimationFrame(evaluate)
  }, true)

  // 初始整窗穿透：只有移到桌宠或气泡/面板上才接收鼠标。
  setIgnore(true)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
else boot()
