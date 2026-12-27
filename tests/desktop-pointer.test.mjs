import test from 'node:test'
import assert from 'node:assert/strict'
import { installDesktopPointerRouting } from '../assets/src/desktop-pointer.js'

function createEnvironment() {
  const calls = []
  const bridge = { setIgnore(value) { calls.push(value) } }
  let pointer = { x: 0, y: 0, visible: false }
  const bubbleEl = {
    nodeType: 1,
    closest(selector) { return selector.includes('#dsh-closure-pet-bubble') ? this : null },
    matches(selector) { return selector.includes('#dsh-closure-pet-bubble') },
    querySelector() { return null },
  }
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback
      this.disconnected = false
      FakeMutationObserver.instances.push(this)
    }
    observe(root, options) { this.root = root; this.options = options }
    disconnect() { this.disconnected = true }
    emit(records) { if (!this.disconnected) this.callback(records) }
  }
  FakeMutationObserver.instances = []

  const win = {
    __petDesktop: bridge,
    __dshClosurePet: { hitTest: (x, y) => x >= 50 && x <= 150 && y >= 50 && y <= 150 },
    MutationObserver: FakeMutationObserver,
    listeners: new Map(),
    frames: new Map(),
    nextFrame: 1,
    addEventListener(type, fn, capture) {
      const key = type + ':' + !!capture
      if (!this.listeners.has(key)) this.listeners.set(key, [])
      this.listeners.get(key).push(fn)
    },
    removeEventListener(type, fn, capture) {
      const key = type + ':' + !!capture
      this.listeners.set(key, (this.listeners.get(key) || []).filter((item) => item !== fn))
    },
    dispatch(type, event) {
      for (const fn of [...(this.listeners.get(type + ':true') || [])]) fn({ ...event })
    },
    requestAnimationFrame(fn) {
      const id = this.nextFrame++
      this.frames.set(id, fn)
      return id
    },
    flushFrame() {
      const pending = [...this.frames.values()]
      this.frames.clear()
      for (const fn of pending) fn()
    },
  }
  const doc = {
    documentElement: { nodeType: 1 },
    elementsFromPoint: () => pointer.visible ? [bubbleEl] : [],
    getElementById: (id) => id === 'dsh-closure-pet-bubble' ? (doc.bubbleBox || null) : null,
  }
  const dispose = installDesktopPointerRouting({ window: win, document: doc, bridge, MutationObserver: FakeMutationObserver })
  return {
    win, doc, bridge, calls, bubbleEl, pointer, dispose,
    observer: FakeMutationObserver.instances.at(-1),
  }
}

test('桌面鼠标路由：移到可交互区立即生效，不等待下一帧', () => {
  const env = createEnvironment()
  assert.deepEqual(env.calls, [true], '初始为整窗穿透')

  env.win.dispatch('mousemove', { clientX: 100, clientY: 100, buttons: 0 })
  assert.deepEqual(env.calls, [true, false], '移到桌宠上立即接收鼠标，不需要先等 rAF')
  env.win.dispatch('mousemove', { clientX: 400, clientY: 400, buttons: 0 })
  assert.deepEqual(env.calls, [true, false, true], '移出后恢复穿透')
})

test('桌面鼠标路由：光标不动时，新出现或隐藏的固定气泡也会更新点击命中', () => {
  const env = createEnvironment()
  env.pointer.x = 1000
  env.pointer.y = 700
  env.win.dispatch('mousemove', { clientX: 1000, clientY: 700, buttons: 0 })
  assert.equal(env.calls.at(-1), true, '气泡尚未出现时仍穿透')

  env.pointer.visible = true
  env.observer.emit([{ type: 'attributes', target: env.bubbleEl }])
  env.win.flushFrame()
  assert.equal(env.calls.at(-1), false, '气泡在指针下出现后，无需新的 mousemove 即可点击')

  env.pointer.visible = false
  env.observer.emit([{ type: 'attributes', target: env.bubbleEl }])
  env.win.flushFrame()
  assert.equal(env.calls.at(-1), true, '气泡消失后，无需移动即可恢复穿透')
})

test('桌面鼠标路由：按住期间保持交互，松开后按实际位置重算', () => {
  const env = createEnvironment()
  env.win.dispatch('mousemove', { clientX: 100, clientY: 100, buttons: 0 })
  env.win.dispatch('mousedown', { clientX: 100, clientY: 100, buttons: 1 })
  env.win.dispatch('mousemove', { clientX: 400, clientY: 400, buttons: 1 })
  assert.equal(env.calls.at(-1), false, '拖拽移出命中区也不能中途变穿透')
  env.win.dispatch('mouseup', { clientX: 400, clientY: 400, buttons: 0 })
  assert.equal(env.calls.at(-1), true, '松开后立即恢复穿透')
})

test('桌面鼠标路由：卸载时释放监听和 DOM 观察器', () => {
  const env = createEnvironment()
  env.dispose()
  assert.equal(env.observer.disconnected, true)
  env.win.dispatch('mousemove', { clientX: 100, clientY: 100, buttons: 0 })
  assert.deepEqual(env.calls, [true], '卸载后不再发送穿透切换')
})

test('桌面鼠标路由：固定气泡弹出动画缩小时，仍按最终布局盒立即接收鼠标', () => {
  const env = createEnvironment()
  env.win.dispatch('mousemove', { clientX: 500, clientY: 400, buttons: 0 })
  assert.equal(env.calls.at(-1), true, '气泡尚未显示时穿透')

  // 模拟 WAAPI 弹出早期：视觉命中盒仍被 scale(.62,.7) 缩小，elementsFromPoint 为空。
  env.doc.bubbleBox = { style: { pointerEvents: 'auto', left: '300px', top: '350px', width: '280px', height: '100px' } }
  env.win.dispatch('mousemove', { clientX: 500, clientY: 400, buttons: 0 })
  assert.equal(env.calls.at(-1), false, '指针落在最终气泡主体内，动画第一帧也不能穿透')

  env.win.dispatch('mousemove', { clientX: 500, clientY: 343, buttons: 0 })
  assert.equal(env.calls.at(-1), false, '右上角关闭按钮的 8px 外伸区域也要能点')

  env.win.dispatch('mousemove', { clientX: 582, clientY: 400, buttons: 0 })
  assert.equal(env.calls.at(-1), true, '布局盒外仍按实际命中恢复穿透')

  env.doc.bubbleBox.style.pointerEvents = 'none'
  env.win.dispatch('mousemove', { clientX: 500, clientY: 400, buttons: 0 })
  assert.equal(env.calls.at(-1), true, '不可点击的普通气泡不会额外挡住下层窗口')
})
