import test from 'node:test'
import assert from 'node:assert/strict'

import { SETTINGS_DEFAULTS } from '../assets/src/shared/protocol.js'

function makeDom() {
  const elements = []
  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase()
      this.style = {}
      this.attrs = {}
      this.dataset = {}
      this.children = []
      this.listeners = {}
      this.parentNode = null
      this.textContent = ''
      this.value = ''
      this.type = ''
      this.offsetWidth = 304
      this.offsetHeight = 480
      this.classList = { add() {}, remove() {} }
      elements.push(this)
    }
    setAttribute(name, value) { this.attrs[name] = String(value); if (name === 'id') this.id = String(value) }
    getAttribute(name) { return this.attrs[name] }
    removeAttribute(name) { delete this.attrs[name] }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = this
      this.children.push(child)
      return child
    }
    removeChild(child) { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parentNode = null; return child }
    remove() { if (this.parentNode) this.parentNode.removeChild(this) }
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn) }
    fire(type) { for (const fn of this.listeners[type] || []) fn({ type, target: this, preventDefault() {}, stopPropagation() {} }) }
    getAnimations() { return [] }
    focus() {}
    getBoundingClientRect() { return { left: 0, right: 100, top: 0, bottom: 100 } }
    contains(target) {
      if (target === this) return true
      for (const child of this.children) {
        if (child.contains && child.contains(target)) return true
        if (child === target) return true
      }
      return false
    }
  }
  const body = new FakeElement('body')
  const document = {
    body, head: new FakeElement('head'), hidden: false,
    createElement: (tag) => new FakeElement(tag),
    documentElement: { classList: { add() {}, remove() {} } },
    getElementById: (id) => elements.find((el) => el.id === id) || null,
    addEventListener() {}, removeEventListener() {},
  }
  const window = { innerWidth: 1600, innerHeight: 1000, addEventListener() {}, removeEventListener() {} }
  return { elements, document, window }
}

function descendants(node, out = []) {
  for (const child of node.children || []) { out.push(child); descendants(child, out) }
  return out
}
const allText = (node) => [node.textContent, ...descendants(node).map((el) => el.textContent)].join(' ')

test('右键面板：仅保留字号调节，气泡宽高随字号自适应；点「完成」收起后预览并保存', async () => {
  const env = makeDom()
  globalThis.window = env.window
  globalThis.document = env.document
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  const { createPanel } = await import('../assets/src/ui/panel.js')
  const settings = { ...SETTINGS_DEFAULTS }
  const calls = { saves: [], previews: [], refresh: 0 }
  const noop = () => {}
  const panel = createPanel({
    settings, saveSettings: (immediate) => calls.saves.push(immediate), resolveFlip: noop,
    layout: noop, repositionForAnchor: noop, applyOpacity: noop, hideBubble: noop,
    refreshBubble: () => calls.refresh++, previewBubble: () => calls.previews.push({ ...settings }),
    audioEnsure: noop, loadSounds: noop, playSound: noop, size: () => ({ w: 300, h: 250 }),
    pet: { pos: { x: 650, y: 400 } }, resetPosition: noop,
  })
  assert.equal(panel.isOpen(), false)
  panel.open()
  assert.equal(panel.isOpen(), true)
  const root = env.document.getElementById('dsh-closure-pet-settings')
  assert.ok(root)
  const initialEls = descendants(root)
  const appearanceToggle = initialEls.find((el) => el.getAttribute('aria-label') === '外观与气泡')
  assert.ok(appearanceToggle)
  appearanceToggle.fire('click')
  const detail = env.document.getElementById('dsh-closure-pet-panel')
  assert.ok(detail)
  const allEls = [...descendants(root), ...descendants(detail)]
  const text = allText(root) + ' ' + allText(detail)
  for (const label of [
    '外观与气泡', '气泡字号', '字号挡位', '小 50% · 中 75% · 大 100%（默认上限），可逐 % 连续调整',
    '气泡宽高、行距与内边距自动缩放，文字完整换行', '分级字体',
  ]) {
    assert.ok(text.includes(label), '面板缺少：' + label)
  }
  assert.equal(text.includes('气泡宽度'), false, '不应再出现宽度调节控件')
  assert.equal(text.includes('气泡高度'), false, '不应再出现高度调节控件')
  const bubbleRanges = allEls.filter((el) => el.tagName === 'INPUT' && el.type === 'range' && String(el.getAttribute('aria-label')).startsWith('气泡'))
  assert.equal(bubbleRanges.length, 1, '气泡调节只保留一个字号滑杆')
  assert.equal(allEls.some((el) => el.tagName === 'BUTTON' && /气泡宽度|气泡高度/.test(String(el.getAttribute('aria-label')))), false)
  const fontSlider = bubbleRanges[0]
  assert.equal(fontSlider.getAttribute('aria-label'), '气泡字号')
  assert.equal(fontSlider.min, 50)
  assert.equal(fontSlider.max, 100)
  assert.equal(fontSlider.step, 1)
  assert.equal(fontSlider.value, 100)
  assert.equal(fontSlider.getAttribute('aria-valuetext'), '100%')

  fontSlider.value = '63'
  fontSlider.fire('input')
  assert.equal(settings.bubbleFontSize, 63)
  assert.equal('bubbleWidth' in settings, false, '取消的宽度字段不再写回设置对象')
  assert.equal('bubbleHeight' in settings, false, '取消的高度字段不再写回设置对象')
  assert.equal(fontSlider.getAttribute('aria-valuetext'), '63%')
  assert.equal(fontSlider.parentNode.children.at(-1).textContent, '63%')
  assert.equal(calls.previews.length, 0, '面板打开时不弹气泡，避免预览被面板挡住')
  assert.equal(calls.saves.at(-1), false)
  assert.equal(calls.refresh, 1, '已显示的气泡只原地重排（自动跟随新字号）')

  const fontButtons = allEls.filter((el) => el.tagName === 'BUTTON' && String(el.getAttribute('aria-label')).startsWith('气泡字号：'))
  assert.deepEqual(fontButtons.map((b) => [b.textContent, b.dataset.value, b.getAttribute('aria-pressed')]), [['小', '50', 'false'], ['中', '75', 'false'], ['大', '100', 'false']])
  const medium = fontButtons.find((b) => b.textContent === '中')
  medium.fire('click')
  assert.equal(settings.bubbleFontSize, 75)
  assert.equal(fontSlider.value, 75)
  assert.equal(medium.getAttribute('aria-pressed'), 'true')
  assert.equal(fontButtons.find((b) => b.textContent === '小').getAttribute('aria-pressed'), 'false')
  assert.equal(calls.saves.at(-1), true)
  assert.equal(calls.previews.length, 0)
  assert.equal(calls.refresh, 2)

  fontSlider.value = '92'
  fontSlider.fire('input')
  assert.equal(settings.bubbleFontSize, 92)
  assert.equal(calls.refresh, 3)
  const done = allEls.find((el) => el.tagName === 'BUTTON' && el.textContent === '完成')
  assert.ok(done)
  done.fire('click')
  assert.equal(panel.isOpen(), false)
  assert.equal(calls.previews.length, 1)
  assert.equal(calls.previews[0].bubbleFontSize, 92)

  // 再次打开会从当前设置同步（例如刚在 DSH 设置页改成 67%）
  settings.bubbleFontSize = 67
  panel.open()
  assert.equal(fontSlider.value, 67)
  assert.equal(fontButtons.every((b) => b.getAttribute('aria-pressed') === 'false'), true)
  // 没有新的外观改动时，直接关闭不会再弹预览
  panel.close()
  assert.equal(calls.previews.length, 1)
  panel.dispose()
})
