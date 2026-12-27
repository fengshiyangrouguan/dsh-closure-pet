import test from 'node:test'
import assert from 'node:assert/strict'

import { APPROVAL_PROMPT_DEFAULT, SETTINGS_DEFAULTS } from '../assets/src/shared/protocol.js'
import { canStartLine } from '../assets/src/ui/text-wrap.js'

// ——— 最小 DOM 桩：只需覆盖 bubble.js 的排版、样式、事件与动画调用 ———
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
      this._innerHTML = ''
      this.textContent = ''
      this.title = ''
      this.tabIndex = -1
      this.type = ''
      this.value = ''
      elements.push(this)
    }
    setAttribute(name, value) {
      this.attrs[name] = String(value)
      if (name === 'id') this.id = String(value)
    }
    getAttribute(name) { return this.attrs[name] }
    removeAttribute(name) { delete this.attrs[name] }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child)
      child.parentNode = this
      this.children.push(child)
      return child
    }
    append(...children) {
      for (const child of children) this.appendChild(child)
    }
    removeChild(child) {
      const i = this.children.indexOf(child)
      if (i >= 0) this.children.splice(i, 1)
      child.parentNode = null
      return child
    }
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn) }
    fire(type, extra) {
      const e = { type, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() { this.stopped = true }, ...extra }
      for (const fn of this.listeners[type] || []) fn(e)
      return e
    }
    getAnimations() { return [] }
    animate() { return { cancel() {} } }
    get innerHTML() { return this._innerHTML }
    set innerHTML(value) { this._innerHTML = String(value) }
    getContext() {
      if (!this._ctx) {
        this._ctx = {
          font: '12px sans-serif',
          measureText(text) {
            const m = /(\d+(?:\.\d+)?)px/.exec(String(this.font))
            const px = m ? Number(m[1]) : 12
            let units = 0
            for (const ch of String(text)) {
              if (ch.codePointAt(0) > 0x2e80) units += 1
              else if (ch === ' ') units += 0.32
              else if (/[A-Z0-9]/.test(ch)) units += 0.62
              else units += 0.52
            }
            return { width: units * px }
          },
        }
      }
      return this._ctx
    }
  }
  const body = new FakeElement('body')
  const head = new FakeElement('head')
  const document = {
    body, head, hidden: false,
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (ns, tag) => new FakeElement(tag),
    getElementById: (id) => elements.find((el) => el.id === id) || null,
    fonts: { load: () => Promise.resolve() },
    addEventListener() {},
  }
  const window = {
    innerWidth: 1600, innerHeight: 1000,
    addEventListener() {}, removeEventListener() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  }
  return { elements, document, window }
}

function installDom(env) {
  globalThis.window = env.window
  globalThis.document = env.document
  globalThis.requestAnimationFrame = env.window.requestAnimationFrame
  globalThis.cancelAnimationFrame = env.window.cancelAnimationFrame
}

const { createBubble, BUBBLE_TYPOGRAPHY } = await import('../assets/src/ui/bubble.js')

function makeState(patch = {}) {
  return {
    balance: { ok: true, stale: false, low: false, recharge: 42.5, bonus: 100, total: 142.5, currency: 'CNY', fetchedAt: 1 },
    spend: { today: 1.2, turnAmount: 0, sources: [] },
    period: 'valley', periodNextChangeAt: Date.now() + 3600000,
    ...patch,
  }
}

function setup({ settings: patch = {}, state: statePatch = {}, window: windowPatch = {}, petPos = { x: 650, y: 400 } } = {}) {
  const env = makeDom()
  Object.assign(env.window, windowPatch)
  installDom(env)
  const settings = { ...SETTINGS_DEFAULTS, bubble: true, bubbleClock: false, ...patch }
  const pet = { pos: { ...petPos }, anchor: null }
  let state = makeState(statePatch)
  const bubble = createBubble({
    getState: () => state,
    pet, size: () => ({ w: 300, h: 250 }), settings,
    offwork: () => '17:30',
    container: env.document.body,
  })
  return {
    bubble, settings, pet, env,
    getState: () => state,
    setState: (next) => { state = next },
    el: () => env.document.getElementById('dsh-closure-pet-bubble'),
    textEl: () => env.document.getElementById('dsh-closure-pet-bubble-text'),
    closeBtn: () => env.document.getElementById('dsh-closure-pet-bubble-close'),
    scrollCue: () => env.document.getElementById('dsh-closure-pet-bubble-scroll-cue'),
  }
}

const sizeOf = (style, axis) => Number.parseFloat(style[axis]) - 6
const fontSizes = (html) => [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]))
const lineHeights = (html) => [...html.matchAll(/line-height:(\d+)px/g)].map((m) => Number(m[1]))
const plain = (html) => String(html).replace(/<[^>]*>/g, '')
const spanTexts = (html) => [...html.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1])

function measureRenderedText(s, fontSize) {
  let n = 0
  for (const ch of Array.from(s)) {
    if (ch.codePointAt(0) > 0x2e80) n += fontSize
    else if (ch === ' ') n += fontSize * 0.32
    else if (/[A-Z0-9]/.test(ch)) n += fontSize * 0.62
    else n += fontSize * 0.52
  }
  return n
}

test('气泡字体规则集中：普通、每轮结束、充值余额与审核气泡的全部文字（含 ×）都使用同一像素字体', () => {
  const ui = setup({ settings: { bubbleClock: false, bubbleFontSize: 100 } })
  assert.match(BUBBLE_TYPOGRAPHY.stack, /^"ArkPixel12"/)
  assert.equal(BUBBLE_TYPOGRAPHY.stack.includes('Segoe UI'), false)
  const expectPixelText = () => {
    const textEl = ui.textEl()
    assert.equal(textEl.style.fontFamily, BUBBLE_TYPOGRAPHY.stack)
    assert.equal(textEl.style.webkitFontSmoothing, BUBBLE_TYPOGRAPHY.webkitSmoothing)
    const closeBtn = ui.closeBtn()
    assert.equal(closeBtn.textContent, '×')
    assert.equal(closeBtn.style.fontFamily, BUBBLE_TYPOGRAPHY.stack)
    assert.equal(Number(closeBtn.style.fontWeight), BUBBLE_TYPOGRAPHY.closeWeight)
    assert.equal(Number.parseFloat(closeBtn.style.fontSize), BUBBLE_TYPOGRAPHY.closeSize)
    assert.equal(closeBtn.style.webkitFontSmoothing, BUBBLE_TYPOGRAPHY.webkitSmoothing)
  }

  ui.bubble.show('普通事件通知')
  expectPixelText()

  ui.bubble.pinTurnComplete('博士！工作完成了！一共消费¥0.12，欢迎下次光临哦~')
  expectPixelText()
  const turnSizes = fontSizes(ui.textEl().innerHTML)
  assert.equal(turnSizes.pop(), 20)
  assert.ok(turnSizes.length >= 1 && turnSizes.every((size) => size === 24), '完成正文及自动换行后的各行使用正文像素字号')
  assert.ok(lineHeights(ui.textEl().innerHTML).every((height) => height === 30))
  assert.equal(ui.textEl().innerHTML.includes('font-weight:'), false)

  ui.bubble.pinRecharge('博士，这是你的充值余额！')
  expectPixelText()
  assert.deepEqual(fontSizes(ui.textEl().innerHTML), [48, 24, 24, 20])
  assert.deepEqual(lineHeights(ui.textEl().innerHTML), [56, 30, 30, 30])
  assert.equal((ui.textEl().innerHTML.match(/font-weight:700/g) || []).length, 1)

  ui.bubble.approval({ id: 'ap-font', tool: 'write', detail: 'note.txt', workspace: 'demo', session: 's1' }, 1)
  expectPixelText()
  assert.ok(ui.env.document.getElementById('dsh-closure-pet-font'), '首次显示审核气泡也必须加载像素字体')
  assert.deepEqual(fontSizes(ui.textEl().innerHTML), [22, 17, 19])
  assert.deepEqual(lineHeights(ui.textEl().innerHTML), [30, 30, 30])
  assert.equal((ui.textEl().innerHTML.match(/font-weight:700/g) || []).length, 1)
  assert.equal(ui.textEl().innerHTML.includes('font-weight:600'), false)
  ui.bubble.dispose()
})

test('字体层级跟随 bubbleTiers：关闭后普通、完成、余额与审核气泡统一为 24px 常规字重且不保留彩色分级', () => {
  const ui = setup({ settings: { bubbleClock: false, bubbleFontSize: 100, bubbleTiers: false } })
  const expectFlat = () => {
    const html = ui.textEl().innerHTML
    const sizes = fontSizes(html)
    assert.ok(sizes.length >= 1)
    assert.ok(sizes.every((size) => size === 24), '所有文字应为同一字号')
    assert.ok(lineHeights(html).every((height) => height === 30), '所有行应为同一行高')
    assert.equal(/font-weight:|color:/.test(html), false, '不再保留粗细、颜色分级')
  }

  ui.bubble.show('普通事件通知')
  expectFlat()
  ui.bubble.pinTurnComplete('博士！工作完成了！一共消费¥0.12，欢迎下次光临哦~')
  expectFlat()
  assert.equal(ui.textEl().style.fontFamily, BUBBLE_TYPOGRAPHY.stack)
  ui.bubble.pinRecharge('博士，这是你的充值余额！')
  expectFlat()
  assert.equal(ui.textEl().style.fontFamily, BUBBLE_TYPOGRAPHY.stack)
  ui.bubble.approval({ id: 'ap-flat', tool: 'write', detail: 'note.txt', workspace: 'demo', session: 's1' }, 1)
  expectFlat()
  assert.equal(ui.textEl().style.fontFamily, BUBBLE_TYPOGRAPHY.stack)
  assert.ok(ui.env.document.getElementById('dsh-closure-pet-font'), '审核气泡也使用已加载的像素字体')
  ui.bubble.dispose()
})

test('仅字号调节：气泡宽高随字号自适应，三档与连续值全部内容完整显示，无裁剪/滚动/省略号', () => {
  const t = setup()
  t.bubble.show()
  assert.equal(t.bubble.isShown(), true)
  const el = t.el()
  const textEl = t.textEl()
  assert.equal(el.style.pointerEvents, 'none')
  assert.equal(t.scrollCue(), null, '不再创建滚动提示')
  assert.equal(el.getAttribute('data-bubble-overflow'), undefined)
  assert.equal(textEl.style.overflowY, 'visible')
  assert.equal(textEl.style.overflowX, 'visible')
  assert.ok(textEl.innerHTML.includes('¥142.50'), '普通气泡仍显示 total 余额')
  assert.deepEqual(fontSizes(textEl.innerHTML), [48, 24, 24])
  assert.deepEqual(lineHeights(textEl.innerHTML), [56, 30, 30])
  const allContent = plain(textEl.innerHTML)
  assert.ok(allContent.includes('今天花掉 ¥1.20'))
  assert.ok(allContent.includes('谷时'))
  const live = t.env.document.getElementById('dsh-closure-pet-bubble-live')
  assert.ok(live, '存在独立屏幕阅读器播报区')
  assert.equal(live.getAttribute('role'), 'status')
  assert.equal(live.getAttribute('aria-live'), 'polite')
  assert.equal(live.getAttribute('aria-atomic'), 'true')
  assert.ok(live.textContent.includes('¥142.50'), '普通通知文本会写入 live region，供读屏播报')
  const sizes = {}
  for (const [name, factor, fonts, lines] of [
    ['large', 100, [48, 24, 24], [56, 30, 30]],
    ['medium', 75, [36, 18, 18], [42, 22, 22]],
    ['continuous', 63, [30, 15, 15], [35, 18, 18]],
    ['small', 50, [24, 12, 12], [28, 15, 15]],
  ]) {
    t.settings.bubbleFontSize = factor
    t.bubble.refresh()
    assert.deepEqual(fontSizes(textEl.innerHTML), fonts, name + ' 字号')
    assert.deepEqual(lineHeights(textEl.innerHTML), lines, name + ' 行高')
    assert.equal(plain(textEl.innerHTML), allContent, name + ' 仍保留全部文本')
    const innerH = Number.parseFloat(textEl.style.height)
    const innerW = Number.parseFloat(textEl.style.width)
    assert.ok(innerH >= lines.reduce((a, b) => a + b, 0), '气泡内容区高度必须容纳所有行')
    assert.ok(innerW >= Math.max(...spanTexts(textEl.innerHTML).map((line, i) => measureRenderedText(line, fonts[i]))))
    assert.equal(textEl.style.overflowY, 'visible')
    assert.equal(el.style.pointerEvents, 'none', '普通气泡不拦截页面事件')
    assert.ok(!/ellipsis|nowrap|overflow:hidden/i.test(textEl.innerHTML), '没有省略号或单行裁切')
    sizes[name] = { w: sizeOf(el.style, 'width'), h: sizeOf(el.style, 'height'), innerH }
  }
  assert.ok(sizes.small.w < sizes.continuous.w && sizes.continuous.w < sizes.medium.w && sizes.medium.w < sizes.large.w, '宽度随字号逐档/连续自适应')
  assert.ok(sizes.small.h < sizes.continuous.h && sizes.continuous.h < sizes.medium.h && sizes.medium.h < sizes.large.h, '高度随字号逐档/连续自适应')
  assert.ok(sizes.small.w < sizes.large.w * 0.56 && sizes.large.w * 0.44 < sizes.small.w)
  assert.ok(sizes.small.h < sizes.large.h * 0.56 && sizes.large.h * 0.44 < sizes.small.h)

  // v3.5 遗留的宽度/高度字段即便仍存在于旧配置或调用方对象里，也不再影响新版气泡。
  const snapshot = { w: el.style.width, h: el.style.height, html: textEl.innerHTML }
  t.settings.bubbleFontSize = 100
  t.bubble.refresh()
  const base = { w: el.style.width, h: el.style.height, html: textEl.innerHTML }
  t.settings.bubbleWidth = 20
  t.settings.bubbleHeight = 20
  t.bubble.refresh()
  assert.deepEqual({ w: el.style.width, h: el.style.height, html: textEl.innerHTML }, base, '宽度/高度调节已彻底取消')
  assert.notDeepEqual(snapshot, undefined)
  t.bubble.hide()
  assert.equal(live.textContent, '', '收起时清空播报区，下一次相同内容通知仍可被重新播报')
  t.bubble.dispose()
})

test('长对话自动换行：全部文字一次性显示，每行行首无标点/符号，气泡更大但不出现滚动或截断', () => {
  const longText = '博士！这次的任务已经全部完成啦，从检查数据、整理文档到最后的验证（每一步都仔细确认过），一共用了很长时间；你可不要忘记休息哦——“辛苦了”这句话，也请留给自己！'
  const widths = {}
  for (const factor of [100, 75, 50]) {
    const t = setup({ settings: { bubbleFontSize: factor } })
    t.bubble.show(longText)
    const el = t.el()
    const textEl = t.textEl()
    const lines = spanTexts(textEl.innerHTML)
    assert.ok(lines.length >= 3, factor + '% 字号下长对话应自动换行')
    assert.equal(lines.join(''), longText, '所有文字（含标点）必须完整保留')
    assert.equal(plain(textEl.innerHTML), longText)
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]) continue
      assert.equal(canStartLine(Array.from(lines[i])[0]), true, `第 ${i + 1} 行以标点/符号开头：${JSON.stringify(lines[i])}`)
    }
    const fonts = fontSizes(textEl.innerHTML)
    const heights = lineHeights(textEl.innerHTML)
    const innerW = Number.parseFloat(textEl.style.width)
    const innerH = Number.parseFloat(textEl.style.height)
    for (let i = 0; i < lines.length; i++) {
      assert.ok(measureRenderedText(lines[i], fonts[i]) <= innerW + 0.01, '单行不得超出气泡文本宽度：' + lines[i])
    }
    assert.ok(heights.reduce((a, b) => a + b, 0) <= innerH + 0.01, '气泡内容区高度含全部行')
    assert.equal(textEl.style.overflowY, 'visible')
    assert.ok(!/ellipsis|nowrap|overflow:hidden/i.test(textEl.innerHTML))
    assert.equal(t.scrollCue(), null)
    assert.equal(el.style.pointerEvents, 'none')
    widths[factor] = { w: sizeOf(el.style, 'width'), h: sizeOf(el.style, 'height') }
    t.bubble.dispose()
  }
  assert.ok(widths[50].w < widths[75].w && widths[75].w < widths[100].w)
  assert.ok(widths[50].h < widths[75].h && widths[75].h < widths[100].h)
  assert.ok(widths[100].h > 180, '长对话的气泡高度应随内容自然撑开，而不是延续旧固定高度裁掉内容')
})

test('审核气泡同样自动换行并完整显示，不再使用单行省略号截断', () => {
  const t = setup()
  const detail = '请检查这段很长的审核说明，它包含足够多的文字用来触发自动换行，并且必须全部显示，不能出现省略号、截断或隐藏内容。'
  t.bubble.approval({ id: 'ap1', tool: 'custom_review', detail, workspace: 'demo', session: 's1' }, 1)
  const textEl = t.textEl()
  const lines = spanTexts(textEl.innerHTML)
  assert.ok(lines.length >= 2)
  assert.equal(lines.join(''), APPROVAL_PROMPT_DEFAULT + 'demo · s1调用 custom_review · ' + detail)
  assert.ok(plain(textEl.innerHTML).includes(detail), '审核详情必须完整保留')
  assert.ok(!/ellipsis|nowrap|overflow:hidden/i.test(textEl.innerHTML))
  assert.equal(textEl.style.overflowY, 'visible')
  assert.equal(t.el().style.pointerEvents, 'none')
  t.bubble.dispose()
})

test('审核气泡：提示语可自定义并即时刷新，留空回退默认提示，计数与详情保持完整', () => {
  const ui = setup({ settings: { approvalPrompt: '请博士先过目这份申请' } })
  const req = { id: 'ap1', tool: 'custom_review', detail: '检查部署配置', workspace: 'demo', session: 's1' }
  ui.bubble.approval(req, 2)
  let lines = spanTexts(ui.textEl().innerHTML)
  assert.equal(lines[0], '请博士先过目这份申请（2 项）')
  assert.equal(lines.join(''), '请博士先过目这份申请（2 项）demo · s1调用 custom_review · 检查部署配置')

  ui.settings.approvalPrompt = '  新提示  '
  ui.bubble.refresh()
  lines = spanTexts(ui.textEl().innerHTML)
  assert.match(lines.join(''), /^新提示（2 项）/)
  assert.equal(lines.join('').includes(APPROVAL_PROMPT_DEFAULT), false, '自定义提示应替换默认提示，而不是叠加显示')

  ui.settings.approvalPrompt = ''
  ui.bubble.refresh()
  lines = spanTexts(ui.textEl().innerHTML)
  assert.ok(lines.join('').startsWith(APPROVAL_PROMPT_DEFAULT + '（2 项）'), '留空必须回退默认提示，不能丢失审核提醒')
  assert.ok(lines.join('').includes('检查部署配置'))
  assert.equal(ui.el().style.pointerEvents, 'none', '审核气泡仍不拦截页面交互')
  ui.bubble.dispose()
})

test('固定充值余额：只显示 recharge、自定义提示语已转义、可收起、跨定时器常驻且不被普通事件覆盖', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubbleFontSize: 50 } })
  const prompt = '博士 <充值> & 余额'
  const ok = ui.bubble.pinRecharge(prompt)
  assert.equal(ok, true)
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), true)
  const el = ui.el()
  const textEl = ui.textEl()
  assert.equal(el.style.display, 'block', '固定气泡显示时必须退出 display:none')
  assert.equal(el.style.pointerEvents, 'auto')
  assert.equal(el.style.cursor, 'pointer')
  assert.equal(el.getAttribute('role'), 'group')
  assert.equal(el.getAttribute('tabindex'), undefined)
  assert.match(el.getAttribute('aria-label'), /DeepSeek 账户充值余额 ¥42\.50/)
  assert.match(el.getAttribute('aria-label'), /博士 <充值> & 余额/)
  assert.match(el.getAttribute('aria-label'), /收起按钮关闭/)
  const closeBtn = ui.closeBtn()
  assert.ok(closeBtn)
  assert.equal(closeBtn.style.display, 'block')
  assert.equal(closeBtn.getAttribute('aria-label'), '收起固定余额气泡')
  assert.equal(closeBtn.type, 'button')
  assert.equal(ui.scrollCue(), null)
  assert.equal(textEl.style.overflowY, 'visible')
  const html = textEl.innerHTML
  assert.equal(plain(html), '¥42.50DeepSeek 账户充值余额博士 &lt;充值&gt; &amp; 余额点击气泡或 × 收起', '金额第一行，提示语和收起说明都完整显示')
  assert.equal(plain(html).includes('¥142.50'), false, '不能把 total / 赠送额度当充值余额')
  assert.equal(plain(html).includes('¥100.00'), false)
  assert.equal(html.includes('&lt;充值&gt;'), true)
  assert.equal(html.includes('<充值>'), false)
  assert.deepEqual(fontSizes(html), [24, 12, 12, 10])
  const innerH = Number.parseFloat(textEl.style.height)
  assert.ok(lineHeights(html).reduce((a, b) => a + b, 0) <= innerH + 0.01)
  for (let i = 0; i < spanTexts(html).length; i++) {
    const lineH = lineHeights(html)[i]
    assert.ok(lineH >= fontSizes(html)[i])
  }

  // 普通通知、点击台词和语音延长都不能覆盖固定气泡
  ui.bubble.show('普通事件通知')
  ui.bubble.dialog('普通点击台词')
  ui.bubble.extend(100000)
  assert.ok(textEl.innerHTML.includes('¥42.50'))
  assert.equal(textEl.innerHTML.includes('普通点击台词'), false)

  // 跨过普通气泡 5.2 秒 / 点击气泡时长仍固定显示
  t.mock.timers.tick(60000)
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), true)

  // 余额轮询更新时固定气泡里的金额与无障碍名称同步更新（仍是 recharge）
  ui.setState(makeState({ balance: { ok: true, stale: false, low: false, recharge: 88.25, bonus: 100, total: 188.25, currency: 'CNY', fetchedAt: Date.now() } }))
  ui.bubble.refresh()
  assert.match(textEl.innerHTML, /¥88\.25/)
  assert.equal(textEl.innerHTML.includes('¥188.25'), false)
  assert.match(el.getAttribute('aria-label'), /DeepSeek 账户充值余额 ¥88\.25/)
  assert.equal(closeBtn.style.display, 'block')

  // 审核提醒临时借用气泡，结束后自动恢复固定余额
  ui.bubble.approval({ id: 'ap1', tool: 'write', detail: 'C:\\demo\\note.txt', workspace: 'demo', session: 's1' }, 1)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT))
  assert.equal(el.getAttribute('role'), undefined)
  assert.equal(el.style.pointerEvents, 'none')
  assert.equal(closeBtn.style.display, 'none')
  assert.equal(ui.bubble.isPinned(), true, '审核只是让位，不应清掉固定意图')
  t.mock.timers.tick(20000)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT))
  ui.bubble.approval(null, 0)
  assert.match(textEl.innerHTML, /¥88\.25/)
  assert.equal(el.getAttribute('role'), 'group')
  assert.equal(closeBtn.style.display, 'block')
  assert.equal(ui.bubble.isPinned(), true)

  // 原生关闭按钮可独立收起；隐藏后不是可聚焦的假按钮
  const closeEvent = closeBtn.fire('click')
  assert.equal(closeEvent.defaultPrevented, true)
  assert.equal(closeEvent.stopped, true)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  assert.equal(el.style.pointerEvents, 'none')
  assert.equal(el.style.display, 'none', '点 × 收起后必须隐藏渲染层，不能只剩透明的空框')
  assert.equal(el.getAttribute('role'), undefined)
  assert.equal(closeBtn.style.display, 'none')
  assert.equal(closeBtn.tabIndex, -1)

  // 点气泡任意文字区域也可收起
  assert.equal(ui.bubble.pinRecharge('再次固定'), true)
  assert.equal(el.style.display, 'block', '重新固定气泡必须恢复显示')
  const event = el.fire('click')
  assert.equal(event.defaultPrevented, true)
  assert.equal(event.stopped, true)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  assert.equal(el.style.display, 'none', '点击气泡本体也必须真正隐藏')

  // 收起后普通气泡恢复正常自动收起
  ui.bubble.show()
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), false)
  assert.equal(el.style.display, 'block')
  assert.equal(ui.el().style.pointerEvents, 'none')
  t.mock.timers.tick(5200)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(el.style.display, 'block', '自动收起先播放退场动画')
  t.mock.timers.tick(260)
  assert.equal(el.style.display, 'none', '退场动画结束后从渲染层彻底移除')
  ui.bubble.dispose()
})

test('气泡退场：动画 finish 立即退出渲染与无障碍树，重新弹出会取消旧的收起计时', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup()
  ui.bubble.show('普通事件通知')
  const el = ui.el()
  const animations = []
  el.animate = function () {
    const animation = {
      listeners: [],
      addEventListener(type, fn) { if (type === 'finish') this.listeners.push(fn) },
      finish() { for (const fn of this.listeners) fn() },
      cancel() {},
    }
    animations.push(animation)
    return animation
  }
  t.mock.timers.tick(5200)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(animations.length, 1, '定时结束后播放退场动画')
  assert.equal(el.style.display, 'block', '退场动画播放期间仍可看见淡出')
  animations[0].finish()
  assert.equal(el.style.display, 'none', 'WAAPI finish 回调必须真正隐藏元素')
  t.mock.timers.tick(260)
  assert.equal(el.style.display, 'none', 'finish 后重复的兜底计时不会改变状态')

  ui.bubble.show('另一个普通事件')
  t.mock.timers.tick(5200)
  assert.equal(el.style.display, 'block')
  const pendingExit = animations[animations.length - 1]
  ui.bubble.pinRecharge('新的固定提示')
  assert.equal(el.style.display, 'block', '退场过程中再次弹出必须恢复显示')
  t.mock.timers.tick(260)
  assert.equal(el.style.display, 'block', '重新弹出必须取消旧的兜底隐藏计时')
  pendingExit.finish()
  assert.equal(el.style.display, 'block', '旧退场动画的 finish 不得隐藏新气泡')
  ui.bubble.hide()
  assert.equal(el.style.display, 'none', '显式收起不等待退场动画')
  ui.bubble.dispose()
})

test('固定余额：无可用余额拒绝、空提示语只显示标题与金额、原生按钮可收起、stale 标记未刷新', () => {
  const bad = setup({ state: { balance: { ok: false, stale: true, recharge: 42.5, total: 42.5, currency: 'CNY' } } })
  assert.equal(bad.bubble.pinRecharge('提示'), false)
  assert.equal(bad.bubble.isShown(), false)
  bad.bubble.dispose()

  const ui = setup({ settings: { bubbleFontSize: 73 } })
  assert.equal(ui.bubble.pinRecharge(''), true)
  const flat = plain(ui.textEl().innerHTML)
  assert.match(flat, /^¥42\.50DeepSeek 账户充值余额点击气泡或 × 收起$/)
  assert.equal(flat.includes('这是你的充值余额'), false)
  assert.equal(ui.el().getAttribute('aria-label'), 'DeepSeek 账户充值余额 ¥42.50。点击气泡或右上角收起按钮关闭。')
  ui.closeBtn().fire('click')
  assert.equal(ui.bubble.isShown(), false)
  ui.bubble.dispose()

  // 已固定的显示遇到后续轮询失败：保留上一次已知充值金额并明确标记未刷新，内容仍然完整
  const staleUi = setup({ settings: { bubbleFontSize: 73 } })
  assert.equal(staleUi.bubble.pinRecharge('原提示'), true)
  staleUi.setState(makeState({
    balance: { ok: false, stale: true, low: false, recharge: 42.5, bonus: 100, total: 142.5, currency: 'CNY' },
  }))
  staleUi.bubble.refresh()
  const staleText = plain(staleUi.textEl().innerHTML)
  assert.match(staleText, /¥42\.50/)
  assert.match(staleText, /未刷新/)
  assert.match(staleText, /原提示/)
  assert.equal(staleUi.bubble.pinRecharge('提示'), false)
  assert.match(staleUi.el().getAttribute('aria-label'), /余额未刷新/)
  staleUi.closeBtn().fire('click')
  assert.equal(staleUi.bubble.isShown(), false)
  staleUi.bubble.dispose()
})

test('极大金额在小字号下自动缩字保持单行完整，且不会出现纵向裁剪或需要滚轮', () => {
  const amount = 1234567890123.45
  const ui = setup({
    settings: { bubbleFontSize: 50 },
    state: { balance: { ok: true, stale: false, low: false, recharge: amount, bonus: 8.88, total: amount + 8.88, currency: 'CNY', fetchedAt: 1 } },
  })
  assert.equal(ui.bubble.pinRecharge('博士，这是你的充值余额！'), true)
  const html = ui.textEl().innerHTML
  const first = /^<span style="([^"]*)">([^<]*)<\/span>/.exec(html)
  assert.ok(first)
  assert.equal(first[2], '¥1234567890123.45', '完整金额必须第一行单行显示')
  const font = Number(/font-size:(\d+)px/.exec(first[1])[1])
  assert.ok(font < 24 && font >= 12, '宽度不够时只对关键金额自动缩小（50% 字号对应基准 24px）')
  assert.equal(html.includes('¥' + (amount + 8.88).toFixed(2)), false, '不能显示含赠送额度的 total')
  assert.equal(ui.el().getAttribute('data-bubble-overflow'), undefined)
  assert.equal(ui.scrollCue(), null)
  assert.equal(ui.textEl().style.overflowY, 'visible')
  assert.ok(Number.parseFloat(ui.textEl().style.height) >= lineHeights(html).reduce((a, b) => a + b, 0))
  ui.bubble.dispose()
})

test('每轮完成通知固定显示：内容完整、点击气泡或 × 收起，跨定时器常驻且不被普通事件覆盖', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubbleFontSize: 75 } })
  const message = '博士！工作完成了！一共消费¥0.12，欢迎下次光临哦~'
  assert.equal(ui.bubble.pinTurnComplete(message), true)
  const el = ui.el()
  const textEl = ui.textEl()
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(plain(textEl.innerHTML), message + '点击气泡或 × 收起')
  assert.equal(ui.scrollCue(), null)
  assert.equal(textEl.style.overflowY, 'visible')
  assert.equal(el.style.pointerEvents, 'auto', '固定完成提示与固定余额一样可点击收起')
  assert.equal(el.style.cursor, 'pointer')
  assert.equal(el.getAttribute('role'), 'group')
  assert.equal(el.getAttribute('tabindex'), undefined)
  assert.match(el.getAttribute('aria-label'), /博士！工作完成了！一共消费¥0\.12/)
  assert.match(el.getAttribute('aria-label'), /点击气泡或右上角收起按钮关闭/)
  assert.equal(el.getAttribute('aria-label').includes('充值余额'), false, '完成提示不能误读为余额')
  const closeBtn = ui.closeBtn()
  assert.equal(closeBtn.style.display, 'block')
  assert.equal(closeBtn.tabIndex, 0)
  assert.equal(closeBtn.getAttribute('aria-label'), '收起固定提示气泡')
  assert.equal(closeBtn.type, 'button')

  // 普通通知、点击台词、语音延长和审核前等待都不能覆盖固定完成气泡。
  ui.bubble.show('普通事件通知')
  ui.bubble.dialog('普通点击台词')
  ui.bubble.extend(100000)
  ui.bubble.show('任务完成B：一共消费¥0.23')
  assert.equal(plain(textEl.innerHTML), message + '点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)

  // 与固定余额一样，不存在到期自动收起。
  t.mock.timers.tick(60000)
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(plain(textEl.innerHTML), message + '点击气泡或 × 收起')

  // 原生关闭按钮可独立收起；隐藏后不是可聚焦的假按钮。
  const closeEvent = closeBtn.fire('click')
  assert.equal(closeEvent.defaultPrevented, true)
  assert.equal(closeEvent.stopped, true)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  assert.equal(el.style.pointerEvents, 'none')
  assert.equal(el.getAttribute('role'), undefined)
  assert.equal(closeBtn.style.display, 'none')
  assert.equal(closeBtn.tabIndex, -1)

  // 点气泡任意文字区域也可收起；收起后普通气泡恢复自动收起。
  assert.equal(ui.bubble.pinTurnComplete('任务完成C：一共消费¥0.34'), true)
  const event = el.fire('click')
  assert.equal(event.defaultPrevented, true)
  assert.equal(event.stopped, true)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  ui.bubble.show()
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), false)
  t.mock.timers.tick(5200)
  assert.equal(ui.bubble.isShown(), false)

  // 空文案、非字符串或关闭气泡设置时不固定。
  assert.equal(ui.bubble.pinTurnComplete('   '), false)
  assert.equal(ui.bubble.pinTurnComplete(null), false)
  assert.equal(ui.bubble.isShown(), false)
  ui.settings.bubble = false
  assert.equal(ui.bubble.pinTurnComplete('任务完成D'), false)
  assert.equal(ui.bubble.isShown(), false)
  ui.bubble.dispose()
})

test('固定气泡按最新内容切换：完成提示替换余额，余额也能替换完成提示，不会定时恢复旧气泡', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubbleFontSize: 75 } })
  assert.equal(ui.bubble.pinRecharge('旧余额提示'), true)
  const textEl = ui.textEl()
  assert.equal(ui.bubble.pinTurnComplete('新的完成提示'), true)
  assert.equal(plain(textEl.innerHTML), '新的完成提示点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(ui.closeBtn().getAttribute('aria-label'), '收起固定提示气泡')
  assert.equal(textEl.innerHTML.includes('¥42.50'), false)
  t.mock.timers.tick(120000)
  assert.equal(plain(textEl.innerHTML), '新的完成提示点击气泡或 × 收起', '完成提示不会到期恢复旧余额')

  assert.equal(ui.bubble.pinRecharge('新余额提示'), true)
  assert.equal(plain(textEl.innerHTML), '¥42.50DeepSeek 账户充值余额新余额提示点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(ui.closeBtn().getAttribute('aria-label'), '收起固定余额气泡')
  assert.match(ui.el().getAttribute('aria-label'), /DeepSeek 账户充值余额 ¥42\.50/)

  assert.equal(ui.bubble.pinTurnComplete('最新完成提示'), true)
  assert.equal(plain(textEl.innerHTML), '最新完成提示点击气泡或 × 收起')
  assert.equal(textEl.innerHTML.includes('¥42.50'), false)
  t.mock.timers.tick(120000)
  assert.equal(plain(textEl.innerHTML), '最新完成提示点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  ui.bubble.dispose()
})

test('审核优先：期间完成通知暂存最新一条，结束后继续固定展示并覆盖旧余额；无待办则恢复原固定气泡', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubbleFontSize: 75 } })
  const approval = { id: 'ap1', tool: 'write', detail: 'note.txt', workspace: 'demo', session: 's1' }
  assert.equal(ui.bubble.pinRecharge('旧余额提示'), true)
  const textEl = ui.textEl()
  ui.bubble.approval(approval, 1)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT))
  assert.equal(ui.bubble.isPinned(), true, '审核只是临时让位，不应清掉固定意图')
  assert.equal(ui.el().style.pointerEvents, 'none')
  assert.equal(ui.closeBtn().style.display, 'none')

  assert.equal(ui.bubble.pinTurnComplete('任务完成B：一共消费¥0.23'), true)
  assert.equal(ui.bubble.pinTurnComplete('任务完成C：一共消费¥0.34'), true)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT), '审核提醒不被完成通知抢占')
  assert.equal(plain(textEl.innerHTML).includes('任务完成B'), false)
  assert.equal(plain(textEl.innerHTML).includes('任务完成C'), false)
  t.mock.timers.tick(20000)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT), '审核未结束时即使超过普通气泡时长也不收起')

  // 审核结束后不再排队逐条播完：只固定展示最新一条完成提示，并覆盖旧的余额气泡。
  ui.bubble.approval(null, 0)
  assert.equal(plain(textEl.innerHTML), '任务完成C：一共消费¥0.34点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(ui.el().style.pointerEvents, 'auto')
  assert.equal(ui.closeBtn().style.display, 'block')
  assert.equal(ui.closeBtn().getAttribute('aria-label'), '收起固定提示气泡')
  t.mock.timers.tick(60000)
  assert.equal(plain(textEl.innerHTML), '任务完成C：一共消费¥0.34点击气泡或 × 收起', '审核结束后固定展示，不自动收起也不恢复旧余额')

  // 再次进入审核但没有新完成通知：结束后恢复已有的固定完成提示。
  ui.bubble.approval({ ...approval, id: 'ap2' }, 1)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT))
  ui.bubble.approval(null, 0)
  assert.equal(plain(textEl.innerHTML), '任务完成C：一共消费¥0.34点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  ui.bubble.dispose()
})

test('审核期间没有旧固定气泡：完成通知待审核关闭后开始固定；关闭气泡会丢弃暂存提示', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubbleFontSize: 100 } })
  const approval = { id: 'ap1', tool: 'write', detail: 'note.txt', workspace: 'demo', session: 's1' }
  ui.bubble.approval(approval, 1)
  const textEl = ui.textEl()
  assert.equal(ui.bubble.isPinned(), false)
  assert.equal(ui.bubble.pinTurnComplete('审核期间完成的任务'), true)
  assert.ok(plain(textEl.innerHTML).includes(APPROVAL_PROMPT_DEFAULT))
  assert.equal(plain(textEl.innerHTML).includes('审核期间完成的任务'), false)
  ui.bubble.approval(null, 0)
  assert.equal(plain(textEl.innerHTML), '审核期间完成的任务点击气泡或 × 收起')
  assert.equal(ui.bubble.isPinned(), true)
  t.mock.timers.tick(60000)
  assert.equal(plain(textEl.innerHTML), '审核期间完成的任务点击气泡或 × 收起')
  ui.bubble.hide()

  ui.bubble.approval({ ...approval, id: 'ap2' }, 1)
  ui.bubble.pinTurnComplete('不应在隐藏后重新出现')
  ui.bubble.hide()
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  ui.bubble.approval(null, 0)
  assert.equal(ui.bubble.isShown(), false)
  assert.equal(ui.bubble.isPinned(), false)
  ui.bubble.dispose()
})

test('极端长文 + 小窗口：自动适配后仍整只气泡在视口内，所有文字一次显示且不滚动', () => {
  const longText = '这是一段非常非常长的任务完成消息，用来模拟极小窗口中的极端情况。'.repeat(12)
  const ui = setup({
    window: { innerWidth: 480, innerHeight: 360 },
    petPos: { x: 100, y: 90 },
    settings: { bubbleFontSize: 100 },
  })
  ui.bubble.show(longText)
  const el = ui.el()
  const textEl = ui.textEl()
  const lines = spanTexts(textEl.innerHTML)
  assert.equal(lines.join(''), longText, '自动适配绝不截断或省略任何字')
  const w = sizeOf(el.style, 'width')
  const h = sizeOf(el.style, 'height')
  assert.ok(w <= 480 - 16, '气泡宽度不超过视口宽度')
  assert.ok(h <= 360 - 16, '气泡高度不超过视口高度')
  const left = Number.parseFloat(el.style.left)
  const top = Number.parseFloat(el.style.top)
  assert.ok(left >= 8 && top >= 8)
  assert.ok(left + w + 6 <= 480, '包含阴影容器仍在窗口内')
  assert.ok(top + h + 6 <= 360, '包含阴影容器仍在窗口内')
  assert.equal(textEl.style.overflowY, 'visible')
  assert.ok(Number.parseFloat(textEl.style.height) >= lineHeights(textEl.innerHTML).reduce((a, b) => a + b, 0))
  assert.ok(fontSizes(textEl.innerHTML)[0] <= 48)
  assert.equal(ui.scrollCue(), null)
  ui.bubble.dispose()
})

test('高密度连续标点在窄窗口：宁可自动缩字也不把标点丢到行首，整只气泡仍在视口内', () => {
  const text = 'A' + '！'.repeat(20)
  const ui = setup({
    window: { innerWidth: 480, innerHeight: 360 },
    petPos: { x: 100, y: 90 },
    settings: { bubbleFontSize: 100 },
  })
  ui.bubble.show(text)
  const el = ui.el()
  const textEl = ui.textEl()
  const lines = spanTexts(textEl.innerHTML)
  assert.equal(lines.join(''), text, '所有感叹号必须全部保留')
  for (const line of lines) assert.equal(canStartLine(Array.from(line)[0]), true, '任何行都不能以感叹号开头')
  const w = sizeOf(el.style, 'width')
  const h = sizeOf(el.style, 'height')
  assert.ok(w <= 480 - 16, '极端标点行自动缩字后宽度仍在视口内')
  assert.ok(h <= 360 - 16)
  const left = Number.parseFloat(el.style.left)
  const top = Number.parseFloat(el.style.top)
  assert.ok(left >= 8 && top >= 8 && left + w + 6 <= 480 && top + h + 6 <= 360)
  assert.ok(fontSizes(textEl.innerHTML)[0] < 48, '仅为了满足“标点不落行首”而在视口内自动缩字')
  assert.equal(textEl.style.overflowY, 'visible')
  assert.equal(ui.scrollCue(), null)
  ui.bubble.dispose()
})

test('显示范围生命周期：停用气泡后所有自动入口失效，旧定时器不会让气泡复活，重新启用后可正常显示', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubble: true, bubbleFontSize: 100 } })

  assert.equal(ui.bubble.pinRecharge('博士，先看余额'), true)
  assert.equal(ui.bubble.isPinned(), true)
  t.mock.timers.tick(15000)
  assert.equal(ui.bubble.isShown(), true, '停用前固定余额正常保持')

  ui.bubble.setEnabled(false)
  assert.equal(ui.bubble.isShown(), false, '隐藏窗口实例时立即收起固定气泡')
  assert.equal(ui.bubble.isPinned(), false)

  // 隐藏期间即使旧调用方继续送入自动通知/异步延长，也不能重开隐藏实例的气泡。
  ui.bubble.show('旧事件')
  ui.bubble.dialog('旧点击台词')
  assert.equal(ui.bubble.pinRecharge('旧余额'), false)
  assert.equal(ui.bubble.pinTurnComplete('旧完成提示'), false)
  ui.bubble.approval({ id: 'old-approval', tool: 'write', detail: 'x', workspace: 'demo', session: 'old' }, 1)
  ui.bubble.extend(30000)
  ui.bubble.refresh()
  ui.bubble.setOffwork()
  assert.equal(ui.bubble.isShown(), false)
  t.mock.timers.tick(120000)
  assert.equal(ui.bubble.isShown(), false, '停用时已经清除所有气泡定时器')
  assert.equal(plain(ui.textEl().innerHTML).includes('旧余额'), false)

  ui.bubble.setEnabled(true)
  t.mock.timers.tick(120000)
  assert.equal(ui.bubble.isShown(), false, '重新显示只恢复入口，不能恢复隐藏前的旧气泡或旧定时器')
  ui.bubble.show('新的窗口实例通知')
  assert.equal(ui.bubble.isShown(), true)
  ui.bubble.dispose()
})

function alarmButtonOf(ui) {
  return ui.el().children.find((child) => child.tagName === 'BUTTON' && child.dataset.petInteractive !== undefined)
}

test('到点提醒临时占用气泡时保留充值余额固定气泡，确认后恢复原提示语与金额', () => {
  const ui = setup({ settings: { bubble: true, rechargePinPrompt: '自定义余额提示' } })
  let confirmed = 0
  assert.equal(ui.bubble.pinRecharge(ui.settings.rechargePinPrompt), true)
  assert.match(plain(ui.textEl().innerHTML), /¥42\.50/)
  assert.match(plain(ui.textEl().innerHTML), /自定义余额提示/)

  ui.bubble.alarm({ title: '专注完成', body: '起来活动一下', event: 'focus-complete' }, true, () => { confirmed += 1 })
  const alarmButton = alarmButtonOf(ui)
  assert.ok(alarmButton)
  assert.equal(alarmButton.style.display, 'block')
  assert.equal(ui.textEl().style.display, 'none', '提醒不能与普通像素气泡叠在一起')
  assert.equal(alarmButton.children[0].textContent, '专注完成')
  assert.equal(alarmButton.children[1].textContent, '起来活动一下')
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), true, '提醒只是暂借显示，不能清除余额彩蛋的固定意图')
  assert.equal(ui.bubble.pinRecharge('提醒期间不能覆盖'), false, '到点提醒优先于新增固定入口')

  alarmButton.fire('click')
  assert.equal(confirmed, 1, '确认提醒应通知番茄钟状态机一次')
  assert.equal(ui.textEl().style.display, '', '提醒关闭后恢复像素气泡内容')
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(plain(ui.textEl().innerHTML).includes('¥42.50'), true)
  assert.equal(plain(ui.textEl().innerHTML).includes('自定义余额提示'), true)
  ui.bubble.dispose()
})

test('到点提醒期间到达的每轮完成通知延后固定，提醒结束后覆盖旧余额且不再恢复旧内容', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ui = setup({ settings: { bubble: true, rechargePinPrompt: '旧余额提示' } })
  assert.equal(ui.bubble.pinRecharge('旧余额提示'), true)
  let confirmed = 0
  ui.bubble.alarm({ title: '休息结束', body: '继续专注', event: 'break-complete' }, true, () => { confirmed += 1 })
  assert.equal(ui.bubble.pinTurnComplete('本轮完成了！'), true)
  assert.equal(plain(ui.textEl().innerHTML).includes('本轮完成了！'), false, '提醒期间暂存而不立即覆盖提醒')
  assert.equal(alarmButtonOf(ui).style.display, 'block')

  alarmButtonOf(ui).fire('click')
  assert.equal(confirmed, 1)
  assert.equal(ui.bubble.isPinned(), true)
  assert.equal(ui.bubble.isShown(), true)
  assert.equal(plain(ui.textEl().innerHTML).includes('本轮完成了！'), true)
  assert.equal(plain(ui.textEl().innerHTML).includes('旧余额提示'), false)
  t.mock.timers.tick(60000)
  assert.equal(ui.bubble.isShown(), true, '提醒结束后由完成通知接管固定展示，不按普通通知自动收起')
  ui.bubble.dispose()
})
