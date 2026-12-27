import test from 'node:test'
import assert from 'node:assert/strict'

import { SETTINGS_DEFAULTS } from '../assets/src/shared/protocol.js'
import { makeSettingsSection } from '../assets/src/ui/settings-page.js'

const h = (type, props, ...children) => {
  const flat = children.flat()
  return { type, props: { ...(props || {}), children: flat.length === 1 ? flat[0] : flat } }
}

function deferred() {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))
const okResponse = () => ({ ok: true, json: async () => ({ ok: true, presence: { ok: true } }) })
const failedPresenceResponse = () => ({ ok: true, json: async () => ({ ok: true, presence: { ok: false, error: 'desktop still running' } }) })

function expand(node, out = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return out
  if (Array.isArray(node)) { for (const n of node) expand(n, out); return out }
  if (typeof node !== 'object') return out
  if (typeof node.type === 'function') {
    expand(node.type(node.props || {}), out)
    return out
  }
  out.push(node)
  expand(node.props && node.props.children, out)
  return out
}

/** 只实现设置页显示逻辑实际用到的 hooks：useState（保存状态供断言）与父组件的同步调用。 */
function render(options = {}) {
  const initial = { ...SETTINGS_DEFAULTS, ...(options.settings || {}) }
  const host = { ...initial }
  const setCalls = []
  const puts = []
  const events = []
  const stateSlots = []
  let hookCursor = 0
  let previews = 0

  const React = {
    createElement: h,
    useState(initialValue) {
      const index = hookCursor++
      if (!(index in stateSlots)) stateSlots[index] = typeof initialValue === 'function' ? initialValue() : initialValue
      const set = (next) => {
        const value = typeof next === 'function' ? next(stateSlots[index]) : next
        if (!Object.is(value, stateSlots[index])) stateSlots[index] = value
      }
      return [stateSlots[index], set]
    },
    // 设置有意的无 useEffect：这里只验证用户操作触发的串行协议，不启动 PresenceStatus 的轮询。
  }

  globalThis.window = {
    __dshClosurePet: {
      get settings() { return { ...host } },
      setSettings(patch, persist) {
        Object.assign(host, patch)
        setCalls.push({ patch: { ...patch }, persist })
        events.push('api:' + patch.displayScope)
      },
      previewBubble: () => { previews++ },
      previewRechargePin: () => true,
    },
  }
  globalThis.fetch = (url, req) => {
    const method = (req && req.method) || 'GET'
    events.push('fetch:' + method + ':' + (method === 'PUT' ? JSON.parse(req.body).settings.displayScope : url))
    if (method === 'PUT') {
      const body = JSON.parse(req.body)
      puts.push({ url, body })
      if (options.fetchImpl) return options.fetchImpl({ url, body, req })
    }
    return Promise.resolve(okResponse())
  }

  hookCursor = 0
  const Section = makeSettingsSection(React)
  const nodes = expand(Section({ close: () => {} }))
  const radio = (value) => nodes.find((n) => n.props && n.props.type === 'radio' && n.props.value === value)
  const checkbox = () => {
    const label = nodes.find((n) => n.props && n.type === 'label'
      && Array.isArray(n.props.children) && n.props.children.some((c) => c && c.props && c.props.children === '启用桌宠'))
    return label.props.children.find((c) => c && c.props && c.props.type === 'checkbox')
  }
  return {
    nodes, host, state: () => stateSlots[0], setCalls, puts, events, radio, checkbox,
    previews: () => previews,
  }
}

test('窗口 → 桌面：点击后先隐藏窗口内桌宠，再按序提交桌面范围，无需等待响应', async () => {
  const response = deferred()
  const view = render({
    settings: { enabled: true, displayScope: 'window' },
    fetchImpl: () => response.promise,
  })
  assert.equal(view.radio('window').props.checked, true)
  assert.equal(view.radio('desktop').props.checked, false)

  view.radio('desktop').props.onChange({ target: { checked: true } })
  assert.equal(view.state().displayScope, 'desktop', '窗口内 React 状态立即隐藏桌宠')
  assert.equal(view.setCalls.length, 0, '在隐藏前不能先切宿主状态')

  await tick()
  assert.deepEqual(view.setCalls, [{ patch: { enabled: true, displayScope: 'desktop' }, persist: false }])
  assert.deepEqual(view.puts[0].body, { settings: { enabled: true, displayScope: 'desktop' } })
  assert.deepEqual(view.events, ['api:desktop', 'fetch:PUT:desktop'], 'api 隐藏先于发往宿主的桌面切换请求')
  assert.equal(view.puts[0].url, '/dsh-closure/config')

  response.resolve(okResponse())
  await tick()
  assert.equal(view.setCalls.length, 1)
  assert.equal(view.previews(), 0, '切换显示范围不触发额外预览')
})

test('桌面 → 窗口：宿主确认成功前不显式点亮窗口内桌宠，确认后才应用窗口目标', async () => {
  const response = deferred()
  const view = render({
    settings: { enabled: true, displayScope: 'desktop' },
    fetchImpl: () => response.promise,
  })
  assert.equal(view.radio('desktop').props.checked, true)

  view.radio('window').props.onChange({ target: { checked: true } })
  assert.equal(view.setCalls.length, 0, '任何 api.setSettings 都可能让窗口内桌宠亮起，必须先等宿主确认')

  await tick()
  assert.equal(view.puts.length, 1)
  assert.deepEqual(view.puts[0].body, { settings: { enabled: true, displayScope: 'window' } })
  assert.equal(view.setCalls.length, 0, 'PUT 尚未返回，宿主仍显示桌面桌宠')
  assert.deepEqual(view.events, ['fetch:PUT:window'])

  response.resolve(okResponse())
  await tick()
  assert.deepEqual(view.setCalls, [{ patch: { enabled: true, displayScope: 'window' }, persist: false }])
  assert.equal(view.host.displayScope, 'window')
  assert.deepEqual(view.events, ['fetch:PUT:window', 'api:window'])
})

test('桌面 → 窗口：宿主报告桌面还没有停掉时，不点亮窗口并回滚到真实桌面选择', async () => {
  const response = deferred()
  const view = render({
    settings: { enabled: true, displayScope: 'desktop' },
    fetchImpl: () => response.promise,
  })
  view.radio('window').props.onChange({ target: { checked: true } })
  await tick()
  assert.equal(view.setCalls.length, 0)

  response.resolve(failedPresenceResponse())
  await tick()
  assert.equal(view.setCalls.length, 0, 'presence.ok=false 时不能调用 api.setSettings 点亮窗口')
  assert.equal(view.host.displayScope, 'desktop', '宿主真实状态仍为桌面')
  assert.equal(view.state().displayScope, 'desktop', '设置页回滚到桌面，避免控件与画面不一致')
  assert.equal(view.state().enabled, true)
  assert.equal(view.previews(), 0)
})

test('快速连点（桌面在途 → 窗口 → 桌面）：过期目标不会在确认后补亮窗口内桌宠', async () => {
  const responses = [deferred(), deferred()]
  let calls = 0
  const view = render({
    settings: { enabled: true, displayScope: 'window' },
    fetchImpl: () => responses[calls++].promise,
  })

  view.radio('desktop').props.onChange({ target: { checked: true } })
  await tick()
  // 第一次桌面切换已经隐藏窗口并到达宿主请求，但响应还没有回来。
  assert.deepEqual(view.setCalls.map((c) => c.patch.displayScope), ['desktop'])
  assert.deepEqual(view.puts.map((p) => p.body.settings.displayScope), ['desktop'])

  view.radio('window').props.onChange({ target: { checked: true } })
  await tick()
  view.radio('desktop').props.onChange({ target: { checked: true } })
  await tick()
  assert.equal(view.puts.length, 1, '窗口请求被后来的桌面选择取代前尚未发出')

  responses[0].resolve(okResponse())
  await tick()
  await tick()
  assert.deepEqual(view.setCalls.map((c) => c.patch.displayScope), ['desktop', 'desktop'], '过期窗口目标的成功响应不能在确认后点亮窗口；最终只确认桌面目标')
  assert.deepEqual(view.puts.map((p) => p.body.settings.displayScope), ['desktop', 'desktop'])

  responses[1].resolve(okResponse())
  await tick()
  assert.equal(view.setCalls.length, 2)
  assert.ok(view.setCalls.every((c) => c.patch.displayScope === 'desktop'), '整个连点过程从未把窗口内桌宠点亮')
  assert.equal(view.host.displayScope, 'desktop')
})

test('快速连点（窗口在途 → 桌面 → 窗口）：桌面启动请求未确认前绝不点亮窗口，最终只确认最后一次选择', async () => {
  const responses = [deferred(), deferred()]
  let calls = 0
  const view = render({
    settings: { enabled: true, displayScope: 'window' },
    fetchImpl: () => responses[calls++].promise,
  })

  view.radio('desktop').props.onChange({ target: { checked: true } })
  await tick()
  assert.deepEqual(view.setCalls.map((c) => c.patch.displayScope), ['desktop'])
  assert.equal(view.puts.length, 1)

  view.radio('window').props.onChange({ target: { checked: true } })
  await tick()
  assert.equal(view.puts.length, 1, '窗口目标排在尚未确认的桌面切换之后')
  assert.ok(view.setCalls.every((c) => c.patch.displayScope === 'desktop'))

  responses[0].resolve(okResponse())
  await tick()
  await tick()
  assert.equal(view.puts.length, 2)
  assert.deepEqual(view.puts[1].body, { settings: { enabled: true, displayScope: 'window' } })
  assert.equal(view.setCalls.length, 1, '宿主正在停桌面/切窗口期间，不能提前调用 api.setSettings 点亮窗口内桌宠')

  responses[1].resolve(okResponse())
  await tick()
  assert.deepEqual(view.setCalls.map((c) => c.patch.displayScope), ['desktop', 'window'])
  assert.equal(view.host.displayScope, 'window')
  assert.deepEqual(view.events, ['api:desktop', 'fetch:PUT:desktop', 'fetch:PUT:window', 'api:window'])
})

test('窗口 → 桌面 → 窗口 同一时刻连点：只提交最后选中的窗口目标，不启动也不等待已取代的桌面切换', async () => {
  const response = deferred()
  const view = render({
    settings: { enabled: true, displayScope: 'window' },
    fetchImpl: () => response.promise,
  })
  view.radio('desktop').props.onChange({ target: { checked: true } })
  view.radio('window').props.onChange({ target: { checked: true } })
  view.radio('desktop').props.onChange({ target: { checked: true } })
  view.radio('window').props.onChange({ target: { checked: true } })
  await tick()
  assert.equal(view.puts.length, 1, '被后续选择取代的中间目标不再发请求')
  assert.deepEqual(view.puts[0].body, { settings: { enabled: true, displayScope: 'window' } })
  assert.equal(view.setCalls.length, 0, '目标一直是实际所在的窗口，不调用 api 也不提前亮起')

  response.resolve(okResponse())
  await tick()
  assert.deepEqual(view.setCalls, [{ patch: { enabled: true, displayScope: 'window' }, persist: false }])
})

test('总开关：在桌面时先隐藏再保存关闭；再从关闭开启且范围仍为桌面时，先允许显示再等宿主启动', async () => {
  const first = deferred()
  let calls = 0
  const view = render({
    settings: { enabled: true, displayScope: 'desktop' },
    fetchImpl: () => [first.promise, Promise.resolve(okResponse())][calls++],
  })
  view.checkbox().props.onChange({ target: { checked: false } })
  assert.equal(view.host.enabled, true, '复选框 React 状态可先更新，但宿主显示尚未被允许打开')
  assert.equal(view.host.displayScope, 'desktop')
  await tick()
  assert.deepEqual(view.setCalls[0], { patch: { enabled: false, displayScope: 'desktop' }, persist: false })
  assert.deepEqual(view.puts[0].body, { settings: { enabled: false, displayScope: 'desktop' } })
  assert.deepEqual(view.events, ['api:desktop', 'fetch:PUT:desktop'])
  first.resolve(okResponse())
  await tick()
  assert.equal(view.host.enabled, false)

  view.checkbox().props.onChange({ target: { checked: true } })
  await tick()
  await tick()
  assert.deepEqual(view.setCalls[1], { patch: { enabled: true, displayScope: 'desktop' }, persist: false })
  assert.equal(view.setCalls[1].persist, false)
  assert.deepEqual(view.puts[1].body, { settings: { enabled: true, displayScope: 'desktop' } })
  assert.equal(view.previews(), 0)
})
