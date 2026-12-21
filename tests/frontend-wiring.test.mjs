import test from 'node:test'
import assert from 'node:assert/strict'

// ---- 最小 DOM 桩：只覆盖工厂在创建/注册阶段会碰到的 API ----
const listeners = []
globalThis.window = {
  innerWidth: 1920,
  innerHeight: 1080,
  __dshClosurePet: { phase: 'running' },
  addEventListener: (t) => listeners.push('win:' + t),
  removeEventListener: () => {},
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  AudioContext: null,
}
globalThis.document = {
  hidden: false,
  body: { appendChild: () => {}, contains: () => false },
  head: { appendChild: () => {} },
  documentElement: { classList: { add: () => {}, remove: () => {} } },
  createElement: () => ({
    style: {}, dataset: {}, appendChild: () => {}, setAttribute: () => {},
    addEventListener: () => {}, getAnimations: () => [], textContent: '',
  }),
  createElementNS: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {} }),
  addEventListener: (t) => listeners.push('doc:' + t),
  getElementById: () => null,
  fonts: { load: () => Promise.resolve() },
}
globalThis.localStorage = { getItem: () => null, setItem: () => {} }
globalThis.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })

const { settings } = await import('../assets/src/core/settings.js')
const { createPanel } = await import('../assets/src/ui/panel.js')
const { createBubble } = await import('../assets/src/ui/bubble.js')
const { createSticker } = await import('../assets/src/ui/sticker.js')
const { createState } = await import('../assets/src/io/state.js')
const { createDrag } = await import('../assets/src/input/drag.js')
const { createLayout } = await import('../assets/src/ui/layout.js')
const { createPlate } = await import('../assets/src/ui/plate.js')

const noop = () => {}
const pet = { pos: { x: 100, y: 100 }, anchor: { h: 'left', v: 'bottom' }, flipped: false }

const baseDeps = {
  settings, saveSettings: noop, resolveFlip: noop, layout: noop, repositionForAnchor: noop,
  applyOpacity: noop, hideBubble: noop, audioEnsure: noop, loadSounds: noop, playSound: noop,
  size: () => ({ w: 450, h: 379 }), pet, resetPosition: noop,
  getState: () => null,
}

test('设置面板工厂：API 与初始状态', () => {
  const panel = createPanel(baseDeps)
  assert.equal(typeof panel.open, 'function')
  assert.equal(typeof panel.close, 'function')
  assert.equal(typeof panel.isOpen, 'function')
  assert.equal(typeof panel.contains, 'function')
  assert.equal(panel.isOpen(), false)
  assert.equal(panel.contains({}), false)
})

test('固定挂牌在所选一侧贴边，关闭锁定后恢复自动换边', async (t) => {
  function makeNode() {
    return {
      style: {}, childNodes: [], offsetWidth: 120, offsetHeight: 24,
      setAttribute: noop,
      appendChild(node) { this.insertBefore(node, null) },
      insertBefore(node, before) {
        if (node.parentNode) node.parentNode.removeChild(node)
        this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node)
        node.parentNode = this
      },
      removeChild(node) {
        this.childNodes.splice(this.childNodes.indexOf(node), 1)
        node.parentNode = null
      },
    }
  }
  t.mock.method(document, 'createElement', makeNode)
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ ok: true, cpu: 42 }) }))
  const container = makeNode()
  const host = { ...makeNode(), offsetWidth: 450, offsetHeight: 379 }
  container.appendChild(host)
  const settings = { plate: true, platePosition: 'bottom', platePositionLocked: false, snapStrength: 200 }
  const pet = { pos: { x: 100, y: 701 }, anchor: { h: null, v: 'bottom' } }
  const layout = createLayout({ host, canvas: makeNode(), settings, pet, plateClearance: () => plate.verticalClearance() })
  const plate = createPlate({
    host, container, settings, pet, size: layout.size,
    constrainPet() { pet.pos = layout.clampPos(pet.pos.x, pet.pos.y) },
  })
  t.after(plate.dispose)
  plate.start()
  await plate.readSample()
  const node = container.childNodes[1]
  assert.equal(node.style.top, '669px')

  settings.platePositionLocked = true
  plate.applySettings()
  assert.equal(node.parentNode, host)
  assert.equal(node.style.position, 'absolute')
  assert.equal(pet.pos.y, 669)
  assert.equal(layout.clampPos(100, 1000).y, 669)
  assert.equal(pet.pos.y + parseInt(node.style.top, 10) + node.offsetHeight, window.innerHeight)
  layout.settle()
  assert.equal(pet.anchor.v, 'bottom')
  assert.equal(pet.pos.y, 669)
  host.offsetHeight = 420
  layout.repositionForAnchor()
  plate.follow()
  assert.equal(pet.pos.y + parseInt(node.style.top, 10) + node.offsetHeight, window.innerHeight)
  host.offsetHeight = window.innerHeight
  assert.equal(layout.clampPos(100, 1000).y, -32)
  host.offsetHeight = 420

  settings.platePosition = 'top'
  pet.pos.y = 0
  plate.applySettings()
  assert.equal(pet.pos.y, 32)
  assert.equal(layout.clampPos(100, -100).y, 32)
  assert.equal(pet.pos.y + parseInt(node.style.top, 10), 0)

  settings.plate = false
  plate.applySettings()
  assert.equal(layout.clampPos(100, -100).y, 0)
  settings.plate = true
  settings.platePositionLocked = false
  pet.pos.y = 0
  plate.applySettings()
  assert.equal(node.parentNode, container)
  assert.equal(node.style.position, 'fixed')
  assert.equal(node.style.top, '428px')
})

test('气泡工厂：API 与初始隐藏', () => {
  const bubble = createBubble(baseDeps)
  assert.equal(typeof bubble.show, 'function')
  assert.equal(typeof bubble.refresh, 'function')
  assert.equal(typeof bubble.hide, 'function')
  assert.equal(typeof bubble.isShown, 'function')
  assert.equal(bubble.isShown(), false)
})

test('番茄钟确认气泡在审核期间让位，恢复后不会被日常对话顶掉', t => {
  const original = document.createElement
  let button
  document.createElement = tag => {
    const el = original(tag)
    if (tag === 'canvas') el.getContext = () => ({ measureText: () => ({ width: 80 }) })
    if (tag === 'button') {
      button = el
      el.append = (...children) => { el.children = children }
      el.addEventListener = (event, fn) => { el[event] = fn }
      el.offsetWidth = 160
      el.offsetHeight = 90
    }
    return el
  }
  const bubble = createBubble({ ...baseDeps, settings: { bubble: true, bubbleScale: 100 } })
  t.after(() => { bubble.dispose(); document.createElement = original })
  let confirmed = false
  const req = { id: 'approval', tool: 'write', detail: 'sample.txt' }
  const show = title => bubble.alarm({ title, body: '提醒' }, true, () => { confirmed = true })
  show('专注完成')
  assert.equal(button.style.display, 'block')
  bubble.approval(req, 1)
  assert.equal(button.style.display, 'none')
  show('休息结束')
  assert.equal(button.style.display, 'none')
  bubble.approval(null, 0)
  bubble.dialog('普通对话')
  bubble.show('普通事件')
  assert.equal(button.children[0].textContent, '休息结束')
  assert.equal(button.style.display, 'block')
  assert.equal(confirmed, false)
  button.click()
  assert.equal(confirmed, true)
  assert.equal(bubble.isShown(), false)
  assert.equal(button.style.display, 'none')
})

test('贴画工厂：show', () => {
  const sticker = createSticker(baseDeps)
  assert.equal(typeof sticker.show, 'function')
})

test('状态工厂：只把 /state 翻译成 conditions/事件，开屏只调度一次', () => {
  let startupCalls = 0
  const conditions = []
  const runtime = {
    setSnapshot: noop,
    setConditions: (c) => conditions.push(c),
    fire: noop,
  }
  const state = createState({
    runtime, showBubble: noop, refreshBubble: noop,
    scheduleStartup: () => { startupCalls++ }, settings, saveSettings: noop,
    layout: noop, repositionForAnchor: noop, resolveFlip: noop, applyOpacity: noop,
    isBubbleShown: () => false,
  })
  assert.equal(state.getState(), null)
  state.applyState(null)
  state.applyState({
    work: { mode: 'thinking' }, balance: { ok: true, low: true }, period: 'peak', periodSeq: 0,
    tools: { ok: 0, fail: 0 }, errors: { count: 0 }, topUpSeq: 0, turnEnd: { seq: 0 },
  })
  assert.deepEqual(conditions[0], { low: true, work: 'thinking' })
  assert.equal(startupCalls, 1)
  state.applyState({
    work: { mode: 'idle' }, balance: { ok: true, low: true }, period: 'peak', periodSeq: 0,
    tools: { ok: 0, fail: 0 }, errors: { count: 0 }, topUpSeq: 0, turnEnd: { seq: 0 },
  })
  assert.deepEqual(conditions[1], { low: true, work: 'idle' })
  assert.equal(startupCalls, 1)
})

test('状态工厂：错误/周期/到账只触发事实事件，不直接播动画', () => {
  const fires = []
  const runtime = {
    setSnapshot: noop,
    setConditions: noop,
    fire: (name) => fires.push(name),
  }
  const state = createState({
    runtime, showBubble: noop, refreshBubble: noop,
    scheduleStartup: noop, settings, saveSettings: noop,
    layout: noop, repositionForAnchor: noop, resolveFlip: noop, applyOpacity: noop,
    isBubbleShown: () => false,
  })
  const base = {
    balance: { ok: true, low: false }, period: 'valley', periodSeq: 0,
    tools: { ok: 0, fail: 0 }, errors: { count: 0 }, topUpSeq: 0,
    turnEnd: { seq: 0 }, work: { mode: 'idle' },
  }
  state.applyState(base)
  state.applyState({ ...base, errors: { count: 1, message: 'boom' } })
  assert.deepEqual(fires, ['error'])
  state.applyState({ ...base, errors: { count: 1 }, period: 'peak', periodSeq: 1 })
  assert.deepEqual(fires, ['error', 'peak_time'])
})

test('待审核优先使用客户端的人工审批状态，旧版宿主使用事件状态', () => {
  let interactions
  const shown = []
  const state = createState({
    runtime: { setSnapshot: noop, setConditions: noop, fire: noop },
    scheduleStartup: noop,
    isBubbleShown: () => false,
    getPendingInteractions: () => interactions,
    showApproval: (approval, count) => shown.push([approval?.id, count]),
  })
  const pendingApprovals = [
    { id: 'review-a', sessionId: 'a', callId: 'call-a' },
    { id: 'review-b', sessionId: 'b', callId: 'call-b' },
  ]
  state.applyState({ pendingApprovals })
  interactions = new Map([
    ['a', { kind: 'approval', callId: 'another-call' }],
    ['b', { kind: 'approval', callId: 'call-b', answerable: true }],
  ])
  state.applyState({ pendingApprovals })
  interactions.clear()
  state.applyState({ pendingApprovals })
  assert.deepEqual(shown, [['review-a', 2], ['review-b', 1], [undefined, 0]])
})

test('拖拽工厂：注册 8 个全局监听并暴露状态', () => {
  const drag = createDrag({
    hitTest: () => false, pet, host: { style: {} },
    clampPos: (x, y) => ({ x, y }), applyPosition: noop, settle: noop,
    refreshBubble: noop, playSegment: noop, showBubble: noop, showValleySticker: noop,
    openPanel: noop, closePanel: noop, panelIsOpen: () => false, insidePanel: () => false,
  })
  for (const w of ['win:pointerdown', 'win:pointermove', 'win:pointerup', 'win:pointercancel', 'win:blur', 'win:click', 'doc:contextmenu', 'doc:keydown']) {
    assert.ok(listeners.includes(w), 'missing ' + w)
  }
  assert.equal(drag.isDragging(), false)
  drag.cancelDrag()
})
