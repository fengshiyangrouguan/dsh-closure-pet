// 桌面副窗的鼠标命中同步。
// Windows 下穿透窗口不会接收点击；光标停住时也不会凭空再发 mousemove。
// 因此除了鼠标移动，还要在可交互界面出现/消失后立刻按最后一次光标位置重算。

var INTERACTIVE_SELECTOR = '#dsh-closure-pet-settings, #dsh-closure-pet-bubble, #dsh-closure-pet-panel, button, input, label, select, textarea, a, canvas, video, [data-pet-interactive]'

export function installDesktopPointerRouting(options) {
  var win = options.window
  var doc = options.document
  var bridge = options.bridge || win.__petDesktop || null
  var Mutation = options.MutationObserver || win.MutationObserver
  var lastIgnore = null

  function setIgnore(value) {
    if (value === lastIgnore) return
    lastIgnore = value
    try { if (bridge && bridge.setIgnore) bridge.setIgnore(value) } catch (e) {}
  }

  function overInteractive(x, y) {
    var api = win.__dshClosurePet
    if (api && typeof api.hitTest === 'function') {
      try { if (api.hitTest(x, y)) return true } catch (e) {}
    }
    // WAAPI 弹出动画通过 transform:scale 收缩命中盒；光标不动时首帧的
    // elementsFromPoint 会漏掉最终气泡区域。固定气泡可点期间按布局盒提前接收鼠标。
    try {
      var bubble = doc.getElementById ? doc.getElementById('dsh-closure-pet-bubble') : null
      if (bubble && bubble.style && bubble.style.pointerEvents !== 'none') {
        var left = parseFloat(bubble.style.left), top = parseFloat(bubble.style.top)
        var width = parseFloat(bubble.style.width), height = parseFloat(bubble.style.height)
        // 右上角关闭按钮比气泡主体高 8px。
        if (isFinite(left) && isFinite(top) && isFinite(width) && isFinite(height)
          && x >= left - 1 && x <= left + width + 1 && y >= top - 8 && y <= top + height + 1) return true
      }
    } catch (e) {}
    var stack = doc.elementsFromPoint ? doc.elementsFromPoint(x, y) : []
    for (var i = 0; i < stack.length; i++) {
      var el = stack[i]
      if (!el || !el.closest) continue
      if (el.closest(INTERACTIVE_SELECTOR)) return true
    }
    return false
  }

  var lastX = 0, lastY = 0, lastButtons = 0
  function evaluate() {
    // 按住鼠标（拖拽/点击）期间保持接收事件，避免移出角色时穿透打断操作。
    if (lastButtons > 0) { setIgnore(false); return }
    setIgnore(!overInteractive(lastX, lastY))
  }

  function onMouseMove(e) {
    lastX = e.clientX; lastY = e.clientY; lastButtons = e.buttons || 0
    // 立即生效，不等下一帧：快速移到气泡并按下时也不能把点击漏到后面的窗口。
    evaluate()
  }
  function onMouseDown(e) {
    if (typeof e.clientX === 'number') lastX = e.clientX
    if (typeof e.clientY === 'number') lastY = e.clientY
    lastButtons = e.buttons || 1
    evaluate()
  }
  function onMouseUp(e) {
    if (typeof e.clientX === 'number') lastX = e.clientX
    if (typeof e.clientY === 'number') lastY = e.clientY
    lastButtons = e.buttons || 0
    evaluate()
  }

  win.addEventListener('mousemove', onMouseMove, true)
  win.addEventListener('mousedown', onMouseDown, true)
  win.addEventListener('mouseup', onMouseUp, true)

  var raf = 0
  function scheduleEvaluate() {
    if (raf) return
    var frame = typeof win.requestAnimationFrame === 'function'
      ? function (fn) { return win.requestAnimationFrame(fn) }
      : function (fn) { return setTimeout(fn, 16) }
    raf = frame(function () { raf = 0; evaluate() })
  }
  function isInteractiveNode(node) {
    if (!node) return false
    if (node.nodeType === 1) {
      if (node.matches && node.matches(INTERACTIVE_SELECTOR)) return true
      if (node.querySelector && node.querySelector(INTERACTIVE_SELECTOR)) return true
    }
    return false
  }
  function affectsInteractive(records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i]
      var target = r.target
      if (target && target.nodeType !== 1) target = target.parentElement
      if (target && target.closest && target.closest(INTERACTIVE_SELECTOR)) return true
      if (r.type === 'childList') {
        var j
        for (j = 0; j < (r.addedNodes ? r.addedNodes.length : 0); j++) if (isInteractiveNode(r.addedNodes[j])) return true
        for (j = 0; j < (r.removedNodes ? r.removedNodes.length : 0); j++) if (isInteractiveNode(r.removedNodes[j])) return true
      }
    }
    return false
  }

  var observer = null
  if (typeof Mutation === 'function' && doc.documentElement) {
    observer = new Mutation(function (records) { if (affectsInteractive(records)) scheduleEvaluate() })
    observer.observe(doc.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'aria-hidden'],
    })
  }

  // 初始整窗穿透：只有移到桌宠或气泡/面板上才接收鼠标。
  setIgnore(true)
  // 初始化后也补算一次：例如页面刷新时鼠标已停在桌宠位置，但没有新的移动事件。
  scheduleEvaluate()

  return function dispose() {
    win.removeEventListener('mousemove', onMouseMove, true)
    win.removeEventListener('mousedown', onMouseDown, true)
    win.removeEventListener('mouseup', onMouseUp, true)
    if (observer) observer.disconnect()
  }
}
