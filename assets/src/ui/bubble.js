// dsh-closure-pet — 像素气泡（工厂）
//
// 结构：一个 fixed 容器里放「SVG 背景（像素边框 + 硬阴影）+ 文本层」，
// 文本用 Ark Pixel 12px 像素字体；整体 pointer-events:none，不挡下面 UI。
// 依赖注入：getState() 读 /state、pet、size()、settings。

import { PREFIX } from '../core/env.js'
import { clockInfo, nextQuote } from './clocktext.js'
import { normalizeBubbleFontSize, normalizeRechargePinPrompt, normalizeApprovalPrompt } from '../shared/protocol.js'
import { wrapText as wrapTextLines } from './text-wrap.js'

// 气泡内所有文字（正文、辅助说明、按钮）共用这一套字体规则。
export const BUBBLE_TYPOGRAPHY = Object.freeze({
  family: 'ArkPixel12',
  stack: '"ArkPixel12", ui-monospace, monospace',
  regularWeight: 400,
  boldWeight: 700,
  webkitSmoothing: 'none',
  fontSmooth: 'never',
  closeSize: 16,
  closeLineHeight: 15,
  closeWeight: 700,
})

const FILE_ACTIONS = new Map([
  ['read', '读取'],
  ['write', '写入'],
  ['edit', '编辑'],
  ['apply_patch', '修改'],
])

function summarizeApproval(request) {
  const tool = request.tool
  const detail = String(request.detail || '').replace(/\s+/g, ' ').trim()
  const fileAction = FILE_ACTIONS.get(tool)
  if (fileAction) {
    const files = tool === 'apply_patch' ? detail.split('、') : [detail]
    const filename = files[0].split(/[\\/]/).filter(Boolean).pop()
    return filename ? fileAction + ' ' + filename + (files.length > 1 ? ' 等文件' : '') : fileAction + '文件'
  }
  if (tool === 'bash' || tool === 'shell' || tool === 'exec_command') {
    return detail ? '执行命令 · ' + detail : '执行命令'
  }
  return [tool ? '调用 ' + tool : '', detail].filter(Boolean).join(' · ') || '请在会话中查看请求'
}

export function createBubble(deps) {
  var getState = deps.getState
  var pet = deps.pet
  var size = deps.size
  var settings = deps.settings
  var container = deps.container

  // ————————————————————— 气泡（像素风）—————————————————————
  // 结构：一个 fixed 容器里放「SVG 背景（像素边框 + 硬阴影）+ 文本层」，
  // 文本用 Ark Pixel 12px 像素字体；整体 pointer-events:none，不挡下面 UI。
  // 像素字体是 12px 设计的矢量轮廓：按当前字号基准取整渲染。
  // 100% 基准 = 3.4.x 的默认字号：金额 48 / 降档 36 / 辅助 24（4× / 3× / 2×）。
  // v3.6 起只保留字号设置：气泡宽高、内边距与行高随字号及文本内容自动适应；文字自动换行并完整展开。
  var BUBBLE_SIZE = 24        // 辅助行（2×）
  var BUBBLE_SIZE_MID = 36    // 金额行降档（3×）
  var BUBBLE_SIZE_BIG = 48    // 金额行（4×）
  var BUBBLE_LINE = 30
  var BUBBLE_PAD = 12
  var BUBBLE_HIDE_MS = 5200
  // 对话/事件气泡：当前 4.2s 作为最短基准，之后按可见字数延长。
  var BUBBLE_MIN_MS = 4200
  var BUBBLE_CHAR_MS = 90
  var BUBBLE_CORNER = 6
  var TAIL_W = 14
  var TAIL_H = 10

  /** 字号缩放系数（0.50–1.00）；100 即现版默认字号并作为上限。 */
  function readBubbleFontFactor() {
    return normalizeBubbleFontSize(settings.bubbleFontSize, 100) / 100
  }
  function scaledPx(base, factor) {
    return Math.max(1, Math.round(base * factor))
  }
  function fontPx(size, factor) {
    var ff = factor === undefined ? 1 : factor
    return Math.max(1, Math.round(size * ff))
  }
  /** 100% 基准字号 → 原始行高（所有气泡共用 56/44/30 三档）。 */
  function baseLineHeight(size) {
    return size >= BUBBLE_SIZE_BIG ? 56 : (size >= BUBBLE_SIZE_MID ? 44 : BUBBLE_LINE)
  }
  /** 当前字号下的行高：随字号比例缩放并向下取整（高度始终由实际行数自动撑开）。 */
  function bubbleLineH(size, factor) {
    var ff = factor === undefined ? 1 : factor
    return Math.max(fontPx(size, ff), Math.floor(baseLineHeight(size) * ff))
  }
  // 最近一次 renderBubble 使用的外框几何参数（拖动重画外框时复用，避免四舍五入不一致）
  var bubbleCornerPx = BUBBLE_CORNER
  var bubbleTailH = TAIL_H
  var bubbleTailW = TAIL_W
  var bubbleEl = null
  var bubbleTextEl = null
  var bubbleCloseBtn = null
  var bubbleLiveEl = null
  var bubbleLiveText = ''
  var bubbleTailEl = null
  var bubbleSvg = null
  var bubbleW = 0
  var bubbleH = 0
  var bubbleTailCenter = 0
  var bubbleTailUp = false
  var bubbleHideTimer = 0
  var bubbleTickTimer = 0
  var bubbleExitTimer = 0
  // 与桌宠所在显示范围绑定；隐藏期间任何旧定时器/异步通知都不得重新显示气泡。
  var bubbleActive = deps.active !== false
  var approval = null
  var approvalCount = 0
  // 审核 > 到点提醒 > 固定提示 > 日常台词。提醒让位给审核时不丢失，审核结束后恢复。
  var alarm = null
  var alarmButton = null
  var alarmTimeout = 0
  // 固定显示提示：bubblePinned 是「要固定」的意图，气泡内容由 bubblePinKind 决定
  // （点击彩蛋的充值余额，或每轮任务完成提示）。审核提醒可以临时借走显示，
  // 审核结束后恢复；只有用户点气泡 / 关闭气泡 / 禁用插件才会清除。
  var bubblePinned = false
  var bubblePinKind = '' // '' | 'recharge' | 'turn-complete'
  var bubblePinPrompt = ''
  var bubblePinText = ''
  // 审核提醒期间到达的最新一条「每轮完成」通知；审核结束后优先固定展示，覆盖旧气泡。
  var bubblePendingTurnEnd = ''

  function cancelAlarmTimer() {
    if (alarmTimeout) { clearTimeout(alarmTimeout); alarmTimeout = 0 }
  }

  function hideBubbleView() {
    if (bubbleEl) {
      syncBubbleInteraction(false, false)
      clearBubbleLiveRegion()
      try { bubbleEl.getAnimations().forEach(function (a) { a.cancel() }) } catch (err) {}
      bubbleEl.style.opacity = '0'
      // WAAPI 的 forwards 动画结束后，Chromium 可能仍让合成层保持旧的 opacity: 1。
      // display:none 同时从渲染和辅助技术树移除，确保点按收起后画面立即消失。
      bubbleEl.style.display = 'none'
    }
    if (alarmButton) alarmButton.style.display = 'none'
    if (bubbleExitTimer) { clearTimeout(bubbleExitTimer); bubbleExitTimer = 0 }
    if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
    if (bubbleHideTimer) { clearTimeout(bubbleHideTimer); bubbleHideTimer = 0 }
  }

  function hideBubble() {
    cancelAlarmTimer()
    alarm = null
    bubbleShown = false
    bubblePinned = false
    bubblePinKind = ''
    bubblePinPrompt = ''
    bubblePinText = ''
    bubblePendingTurnEnd = ''
    approval = null
    approvalCount = 0
    bubbleMode = 'info'
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleEventRows = null
    bubbleEventText = ''
    hideBubbleView()
  }

  function dismissAlarm() {
    cancelAlarmTimer()
    alarm = null
    if (alarmButton) alarmButton.style.display = 'none'
    if (approval || bubbleMode !== 'alarm') return
    bubbleMode = 'info'
    bubbleShown = false
    hideBubbleView()
    if (!bubbleActive || !settings.bubble) return
    if (bubblePendingTurnEnd) {
      var pendingText = bubblePendingTurnEnd
      bubblePendingTurnEnd = ''
      showTurnEndPin(pendingText)
      return
    }
    if (bubblePinned && bubblePinKind) restorePinnedBubble()
  }

  function presentAlarm() {
    if (!alarm || approval || !bubbleActive || !settings.bubble) return
    cancelAlarmTimer()
    clearAutoHideTimers()
    bubbleShown = false
    hideBubbleView()
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleMode = 'alarm'
    bubbleShown = true
    refreshBubble()
    popBubbleIn()
    if (!alarm.confirm) alarmTimeout = setTimeout(dismissAlarm, 7500)
  }

  function showAlarm(copy, confirm, onConfirm) {
    alarm = { copy: copy, confirm: confirm, onConfirm: onConfirm }
    presentAlarm()
  }

  function renderAlarm() {
    if (!alarmButton) {
      alarmButton = document.createElement('button')
      alarmButton.type = 'button'
      alarmButton.dataset.petInteractive = ''
      alarmButton.style.cssText = 'position:absolute;box-sizing:border-box;left:0;top:0;width:max-content;max-width:calc(100vw - 20px);' +
        'padding:10px 14px;background:#232333;color:#faf9ff;border:1px solid #686485;border-radius:13px;' +
        'box-shadow:0 5px 15px #0003;font:13px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;text-align:left;' +
        'pointer-events:auto;cursor:pointer;white-space:normal'
      var title = document.createElement('strong')
      title.style.cssText = 'display:block;font-size:15px'
      var action = document.createElement('span')
      action.style.cssText = 'display:block;margin-top:5px;text-align:right;color:#c3bcff;font-size:12px'
      alarmButton.append(title, document.createElement('span'), action)
      alarmButton.addEventListener('click', function () {
        if (alarm && alarm.onConfirm) alarm.onConfirm()
        dismissAlarm()
      })
      bubbleEl.appendChild(alarmButton)
    }
    syncBubbleInteraction(false, false)
    bubbleTextEl.style.display = bubbleSvg.style.display = 'none'
    alarmButton.style.display = 'block'
    var parts = alarmButton.children
    parts[0].textContent = alarm.copy.title
    parts[0].style.color = alarm.copy.event === 'focus-complete' ? '#86ead1' : '#ffabb3'
    parts[1].textContent = alarm.copy.body
    parts[2].textContent = alarm.confirm ? '知道了 ✓' : '点击收起'
    bubbleW = alarmButton.offsetWidth
    bubbleH = alarmButton.offsetHeight
    bubbleEl.style.width = bubbleW + 'px'
    bubbleEl.style.height = bubbleH + 'px'
    placeBubble()
  }

  function setBubbleEnabled(on) {
    on = !!on
    if (bubbleActive === on) return
    bubbleActive = on
    if (!on) hideBubble()
  }
  var bubbleEventText = ''
  var bubbleEventRows = null
  var bubbleEventUntil = 0
  var bubbleDialogText = ''
  var bubbleDialogUntil = 0
  // 常规气泡里的那句台词：只在没有事件/对话/审核时刷新，避免每秒乱跳
  var bubbleQuote = ''
  var bubbleMode = 'info'   // 'event' | 'dialog' | 'info' | 'approval' | 'pin' | 'alarm'

  function ensureFont() {
    if (document.getElementById('dsh-closure-pet-font')) return
    var st = document.createElement('style')
    st.id = 'dsh-closure-pet-font'
    st.textContent = '@font-face{font-family:' + BUBBLE_TYPOGRAPHY.family + ';src:url("' + PREFIX
      + '/assets/fonts/ark-pixel-12px-zh_hans.woff2") format("woff2");font-display:block}'
    document.head.appendChild(st)
    // 字体是异步加载的：加载完重排一次，避免用回退字体量错宽度
    try {
      document.fonts.load('12px "' + BUBBLE_TYPOGRAPHY.family + '"').then(function () {
        if (bubbleShown) refreshBubble()
      }).catch(function () {})
    } catch (err) {}
  }

  function ensureBubble() {
    if (bubbleEl) return
    bubbleEl = document.createElement('div')
    bubbleEl.id = 'dsh-closure-pet-bubble'
    bubbleEl.style.cssText = [
      'position:fixed', 'left:0', 'top:0', 'z-index:2147482002',
      'pointer-events:none', 'opacity:0',
      'transform-origin:center bottom',
      'filter:none',
    ].join(';')

    bubbleSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    bubbleSvg.setAttribute('shape-rendering', 'crispEdges')
    bubbleSvg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible'
    bubbleEl.appendChild(bubbleSvg)

    // 固定显示时整块气泡可点按收起，由 renderBubble 动态切换 pointer-events。
    // 气泡高度总是由全部文本行撑开，不创建滚动容器，也不需要滚轮查看。

    bubbleTextEl = document.createElement('div')
    bubbleTextEl.id = 'dsh-closure-pet-bubble-text'
    bubbleTextEl.style.cssText = [
      'position:absolute', 'white-space:pre',
      'font-family:' + BUBBLE_TYPOGRAPHY.stack,
      'font-size:' + fontPx(BUBBLE_SIZE, 1) + 'px',
      'line-height:' + bubbleLineH(BUBBLE_SIZE, 1) + 'px',
      'color:#20232a', 'letter-spacing:0',
      '-webkit-font-smoothing:' + BUBBLE_TYPOGRAPHY.webkitSmoothing,
      'font-smooth:' + BUBBLE_TYPOGRAPHY.fontSmooth,
      'text-rendering:geometricPrecision',
      'box-sizing:border-box',
    ].join(';')
    bubbleEl.appendChild(bubbleTextEl)

    // 固定余额气泡自带常驻的原生关闭按钮，不随文字排版变化。
    bubbleCloseBtn = document.createElement('button')
    bubbleCloseBtn.id = 'dsh-closure-pet-bubble-close'
    bubbleCloseBtn.type = 'button'
    bubbleCloseBtn.textContent = '×'
    bubbleCloseBtn.setAttribute('aria-label', '收起固定余额气泡')
    bubbleCloseBtn.style.cssText = [
      'position:absolute', 'display:none', 'z-index:2', 'box-sizing:border-box',
      'width:20px', 'height:20px', 'padding:0', 'margin:0', 'top:-8px', 'right:1px',
      'border:2px solid #20232a', 'border-radius:5px', 'background:#fff', 'color:#20232a',
      'text-align:center', 'cursor:pointer',
      'pointer-events:auto', 'box-shadow:1px 1px 0 rgba(0,0,0,.25)',
    ].join(';')
    bubbleCloseBtn.style.fontFamily = BUBBLE_TYPOGRAPHY.stack
    bubbleCloseBtn.style.fontSize = BUBBLE_TYPOGRAPHY.closeSize + 'px'
    bubbleCloseBtn.style.lineHeight = BUBBLE_TYPOGRAPHY.closeLineHeight + 'px'
    bubbleCloseBtn.style.fontWeight = String(BUBBLE_TYPOGRAPHY.closeWeight)
    bubbleCloseBtn.style.webkitFontSmoothing = BUBBLE_TYPOGRAPHY.webkitSmoothing
    bubbleCloseBtn.style.fontSmooth = BUBBLE_TYPOGRAPHY.fontSmooth
    bubbleCloseBtn.addEventListener('click', function (e) {
      if (!bubblePinned || bubbleMode !== 'pin') return
      e.preventDefault()
      e.stopPropagation()
      hideBubble()
    })
    bubbleEl.appendChild(bubbleCloseBtn)

    // 屏幕阅读器播报区：普通气泡的文本变化（完成提示、通知等）通过 aria-live 读出来。
    bubbleLiveEl = document.createElement('div')
    bubbleLiveEl.id = 'dsh-closure-pet-bubble-live'
    bubbleLiveEl.setAttribute('role', 'status')
    bubbleLiveEl.setAttribute('aria-live', 'polite')
    bubbleLiveEl.setAttribute('aria-atomic', 'true')
    bubbleLiveEl.style.cssText = [
      'position:absolute', 'width:1px', 'height:1px', 'padding:0', 'margin:-1px',
      'overflow:hidden', 'clip:rect(0,0,0,0)', 'white-space:nowrap', 'border:0',
    ].join(';')
    bubbleEl.appendChild(bubbleLiveEl)

    bubbleEl.addEventListener('click', function (e) {
      if (!bubblePinned || bubbleMode !== 'pin') return
      e.preventDefault()
      e.stopPropagation()
      hideBubble()
    })

    ;(container || document.body).appendChild(bubbleEl)
  }

  // 单行最大宽度（CSS px，100% 基准）。24px 像素字体下一个汉字正好 24px，
  // 放宽到 420（约 17 字）让常见内容单行显示，超长仍会折行兜底。
  var BUBBLE_MAX_W = 420

  function measureText(text, size, bold, factor) {
    var px = fontPx(size || BUBBLE_SIZE, factor === undefined ? 1 : factor)
    var cv = measureText._cv || (measureText._cv = document.createElement('canvas'))
    var ctx = cv.getContext('2d')
    ctx.font = (bold ? BUBBLE_TYPOGRAPHY.boldWeight : BUBBLE_TYPOGRAPHY.regularWeight) + ' ' + px + 'px ' + BUBBLE_TYPOGRAPHY.stack
    return ctx.measureText(text).width
  }

  /** 按像素宽度折行：优先在空格处断（英文），中文按字符断 */
  function wrapText(text, maxWidth, size, bold, factor) {
    return wrapTextLines(text, maxWidth, function (part) {
      return measureText(part, size, bold, factor)
    })
  }

  // 像素气泡外框：四角切 4px 斜角；尾巴默认朝下（气泡在桌宠上方），
  // 桌面边缘放不下时气泡翻到下方，尾巴改为朝上。
  function bubblePath(w, h, tailX, tailUp) {
    var c = bubbleCornerPx
    var t = bubbleTailH
    var tw = bubbleTailW
    if (!tailUp) {
      var bodyH = h - t
      return [
        'M', c, 0, 'H', w - c, 'V', c, 'H', w, 'V', bodyH - c, 'H', w - c, 'V', bodyH,
        'H', tailX + tw, 'V', h, 'H', tailX, 'V', bodyH,
        'H', c, 'V', bodyH - c, 'H', 0, 'V', c, 'Z',
      ].join(' ')
    }
    var top = t
    return [
      'M', c, top, 'H', tailX, 'V', 0, 'H', tailX + tw, 'V', top,
      'H', w - c, 'V', top + c, 'H', w, 'V', h - c, 'H', w - c, 'V', h,
      'H', c, 'V', h - c, 'H', 0, 'V', top + c, 'H', c, 'Z',
    ].join(' ')
  }

  // 只重画外框/尾巴（拖动时每帧调用，不重复折行与排版）
  function drawBubbleFrame() {
    var w = bubbleW
    var h = bubbleH
    var tw = bubbleTailW
    var tailX = Math.round(Math.min(
      Math.max(8, bubbleTailCenter - tw / 2),
      w - tw - 8,
    ))
    bubbleSvg.setAttribute('width', String(w + 6))
    bubbleSvg.setAttribute('height', String(h + 6))
    bubbleSvg.setAttribute('viewBox', `0 0 ${w + 6} ${h + 6}`)
    var d = bubblePath(w, h, tailX, bubbleTailUp)
    bubbleSvg.innerHTML =
      '<path d="' + d + '" fill="#000" fill-opacity=".32" transform="translate(3,3)"/>' +
      '<path d="' + d + '" fill="#ffffff" stroke="#20232a" stroke-width="2"/>'
  }

  // 气泡内容按「行」渲染，每行可独立字号/颜色/粗细。行对象：{ text, size, color, bold, shrink }
  // shrink = true 的行为「必须单行显示的关键信息」（如固定显示的充值余额），过宽时自动缩小到刚好放下。
  // 兼容旧调用：直接给字符串数组时按辅助字号渲染。
  function normalizeRows(rows) {
    var out = []
    var tiers = settings.bubbleTiers !== false
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i]
      if (r === null || r === undefined) continue
      if (typeof r === 'string') out.push({ text: r, size: BUBBLE_SIZE })
      else out.push({
        text: String(r.text === undefined || r.text === null ? '' : r.text),
        size: tiers ? (r.size || BUBBLE_SIZE) : BUBBLE_SIZE,
        color: tiers ? (r.color || '') : '',
        bold: tiers ? !!r.bold : false,
        shrink: !!r.shrink,
      })
    }
    return out
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  function evenCeil(n) {
    return Math.ceil(n / 2) * 2
  }

  /** 仅固定余额气泡可点按收起，带常驻原生关闭按钮；普通气泡永不拦截页面鼠标/键盘。 */
  function syncBubbleInteraction(isPinnedView) {
    if (!bubbleEl) return
    bubbleEl.style.pointerEvents = isPinnedView ? 'auto' : 'none'
    bubbleEl.style.cursor = isPinnedView ? 'pointer' : ''
    try {
      if (isPinnedView) {
        // 外层是分组而不是按钮：内部只有原生关闭按钮，避免嵌套交互元素。
        bubbleEl.setAttribute('role', 'group')
        bubbleEl.removeAttribute('tabindex')
        bubbleEl.setAttribute('aria-label', pinnedAriaLabel())
        bubbleEl.title = '点击气泡收起'
      } else {
        bubbleEl.removeAttribute('role')
        bubbleEl.removeAttribute('tabindex')
        bubbleEl.removeAttribute('aria-label')
        bubbleEl.title = ''
      }
      if (bubbleCloseBtn) {
        bubbleCloseBtn.style.display = isPinnedView ? 'block' : 'none'
        bubbleCloseBtn.tabIndex = isPinnedView ? 0 : -1
        if (isPinnedView) {
          bubbleCloseBtn.setAttribute('aria-label', bubblePinKind === 'turn-complete' ? '收起固定提示气泡' : '收起固定余额气泡')
        }
      }
      bubbleEl.removeAttribute('data-bubble-overflow')
    } catch (err) {}
  }

  function renderBubble(rows, tailCenterX, tailUp) {
    ensureFont()
    ensureBubble()
    if (alarmButton) alarmButton.style.display = 'none'
    bubbleTextEl.style.display = bubbleSvg.style.display = ''
    var requestedFF = readBubbleFontFactor()
    // 普通、固定与审核气泡统一走同一套字体层级规则（bubbleTiers 同时覆盖三者）。
    var sourceRows = normalizeRows(rows)

    /** 在给定字号系数与文本折行宽度下完整排好全部内容，再据此反推气泡宽高（内容驱动、永不裁剪）。 */
    function layoutAt(ff, wrapWidth) {
      var pad = scaledPx(BUBBLE_PAD, ff)
      var tailH = scaledPx(TAIL_H, ff)
      var tailW = scaledPx(TAIL_W, ff)
      var corner = scaledPx(BUBBLE_CORNER, ff)
      var drawn = []
      var widest = 0
      var contentHeight = 0
      for (var i = 0; i < sourceRows.length; i++) {
        var row = sourceRows[i]
        var drawSize = row.size
        // 关键金额始终单行完整显示：可用宽度不够时逐级缩小（不高于当前字号），而不是把数字拆成两行或截断。
        if (row.shrink) {
          while (fontPx(drawSize, ff) > 12 && measureText(row.text, drawSize, row.bold, ff) > wrapWidth) drawSize -= 2
        }
        var parts = wrapText(row.text, wrapWidth, drawSize, row.bold, ff)
        for (var pi = 0; pi < parts.length; pi++) {
          var part = parts[pi]
          drawn.push({ ...row, size: drawSize, text: part })
          widest = Math.max(widest, measureText(part, drawSize, row.bold, ff))
          contentHeight += bubbleLineH(drawSize, ff)
        }
      }
      if (!drawn.length || !(contentHeight > 0)) {
        drawn = [{ text: '', size: BUBBLE_SIZE, color: '', bold: false }]
        contentHeight = bubbleLineH(BUBBLE_SIZE, ff)
      }
      var innerW = Math.max(1, Math.ceil(widest))
      var innerH = Math.max(1, Math.ceil(contentHeight))
      var w = evenCeil(innerW + pad * 2 + 4)
      var h = evenCeil(innerH + pad * 2 + tailH)
      return { ff: ff, pad: pad, tailH: tailH, tailW: tailW, corner: corner, innerW: innerW, innerH: innerH, w: w, h: h, drawn: drawn }
    }

    var maxBubbleW = Math.max(80, window.innerWidth - 16)
    var maxBubbleH = Math.max(80, window.innerHeight - 16)
    var baseLimit = BUBBLE_MAX_W
    function viewportWrapLimit(ff) {
      var p = scaledPx(BUBBLE_PAD, ff)
      // 预留最大字号的约一个字符宽度作为“标点悬挂”余量，保证整个气泡严格落在视口内。
      return Math.max(40, window.innerWidth - 16 - (p * 2 + 4) - fontPx(BUBBLE_SIZE_BIG, ff))
    }

    // 默认排版：字号越小，字号字形、行高、内边距与最大折行宽度都按同一比例缩小，气泡整体随字号自适应。
    var preferredWrap = Math.max(24, Math.min(Math.floor(baseLimit * requestedFF), viewportWrapLimit(requestedFF)))
    var layout = layoutAt(requestedFF, preferredWrap)
    // 极窄视口下若悬挂标点让气泡略宽于视口，则逐步收窄折行宽度重排，依然全部显示。
    var narrowTries = 0
    while (layout.w > maxBubbleW && preferredWrap > 40 && narrowTries++ < 12) {
      preferredWrap = Math.max(24, preferredWrap - Math.max(8, Math.ceil((layout.w - maxBubbleW) / 2)))
      layout = layoutAt(requestedFF, preferredWrap)
    }
    // 极端长文或小窗口：先利用可用最大宽度减少行数；仍放不下时自动降低完整排版的字号，绝不以截断/滚动代替。
    if (layout.h > maxBubbleH) {
      var widerWrap = Math.max(40, Math.min(Math.floor(baseLimit * requestedFF), viewportWrapLimit(requestedFF)))
      var wider = layoutAt(requestedFF, Math.max(widerWrap, preferredWrap))
      if (wider.h < layout.h && wider.w <= maxBubbleW) layout = wider
    }
    // 极高密度的连续标点无法在不落行首的前提下拆行，可能让行宽超出视口：同样用自动缩字把整行收进视口。
    if (layout.h > maxBubbleH || layout.w > maxBubbleW) {
      var fitFF = requestedFF
      while ((layout.h > maxBubbleH || layout.w > maxBubbleW) && fitFF > 0.1) {
        fitFF = Math.max(0.1, Math.round((fitFF - 0.05) * 100) / 100)
        var fitWrap = Math.max(24, Math.min(Math.floor(baseLimit * fitFF), viewportWrapLimit(fitFF)))
        layout = layoutAt(fitFF, fitWrap)
      }
    }

    var ff = layout.ff
    var pad = layout.pad
    var tailH = layout.tailH
    var tailW = layout.tailW
    var corner = layout.corner
    var innerW = layout.innerW
    var innerH = layout.innerH
    var w = layout.w
    var h = layout.h
    var drawn = layout.drawn
    bubbleTailH = tailH
    bubbleTailW = tailW
    bubbleCornerPx = corner
    bubbleW = w
    bubbleH = h
    // 容器本身没有内容流（子元素全是绝对定位），必须显式给尺寸
    bubbleEl.style.width = (w + 6) + 'px'
    bubbleEl.style.height = (h + 6) + 'px'

    bubbleTailCenter = tailCenterX || w / 2
    bubbleTailUp = !!tailUp
    drawBubbleFrame()

    bubbleTextEl.style.left = (pad + 2) + 'px'
    bubbleTextEl.style.top = ((tailUp ? tailH : 0) + pad + 1) + 'px'
    // 关闭按钮的底边对齐文本区顶端，不盖住第一行的金额或提示语。
    if (bubbleCloseBtn) bubbleCloseBtn.style.top = ((tailUp ? tailH : 0) + pad + 1 - 20) + 'px'
    bubbleTextEl.style.width = innerW + 'px'
    bubbleTextEl.style.height = innerH + 'px'
    bubbleTextEl.style.fontSize = fontPx(BUBBLE_SIZE, ff) + 'px'
    bubbleTextEl.style.lineHeight = bubbleLineH(BUBBLE_SIZE, ff) + 'px'
    bubbleTextEl.style.fontFamily = BUBBLE_TYPOGRAPHY.stack
    bubbleTextEl.style.webkitFontSmoothing = BUBBLE_TYPOGRAPHY.webkitSmoothing
    bubbleTextEl.style.overflowX = 'visible'
    bubbleTextEl.style.overflowY = 'visible'

    // 逐行建 span：字号 / 颜色 / 粗细各自独立；框高已经等于全部行高之和，没有裁剪、省略号或滚动容器。
    var html = ''
    for (var ri = 0; ri < drawn.length; ri++) {
      var rr = drawn[ri]
      var lineH = bubbleLineH(rr.size, ff)
      var style = 'display:block;font-size:' + fontPx(rr.size, ff) + 'px;line-height:' + lineH + 'px'
      if (rr.color) style += ';color:' + rr.color
      if (rr.bold) style += ';font-weight:' + BUBBLE_TYPOGRAPHY.boldWeight
      html += '<span style="' + style + '">' + escapeHtml(rr.text) + '</span>'
    }
    bubbleTextEl.innerHTML = html
    var liveText = drawn.map(function (row) { return row.text }).join('\n')
    if (bubbleLiveEl && liveText !== bubbleLiveText) {
      bubbleLiveText = liveText
      bubbleLiveEl.textContent = liveText
    }
    syncBubbleInteraction(bubblePinned && bubbleMode === 'pin')
  }

  function fmtMoney(value, currency) {
    if (value === null || value === undefined) return '--'
    var n = Number(value)
    if (!isFinite(n)) return '--'
    return (currency === 'USD' ? '$' : '¥') + n.toFixed(2)
  }

  /** HH:MM:SS（倒计时显示用） */
  function hhmmss(ms) {
    var totalMinutes = Math.max(0, Math.round(ms / 60000))
    var pad = function (n) { return String(n).padStart(2, '0') }
    var h = Math.floor(totalMinutes / 60)
    var m = totalMinutes % 60
    // 不足 1 小时时不显示「00时」，读起来更短
    return (h > 0 ? pad(h) + '时' : '') + pad(m) + '分'
  }

  var PROVIDER_ALIAS = {
    deepseek: '官方',
    openai: 'OpenAI',
    anthropic: 'Claude',
    google: 'Google',
    xai: 'Grok',
  }

  /** provider 缩写；未知/空返回空串（由调用方决定是否省略） */
  function shortProvider(provider) {
    var p = String(provider || '').trim()
    if (!p) return ''
    var alias = PROVIDER_ALIAS[p.toLowerCase()]
    if (alias) return alias
    return p.length > 8 ? p.slice(0, 8) : p
  }

  /** 模型缩写：去掉 deepseek- 前缀与日期后缀，太长再截断 */
  function shortModel(model) {
    var m = String(model || '').trim()
    if (!m) return ''
    m = m.replace(/^deepseek-/i, '').replace(/-\d{8}$/, '')
    return m.length > 14 ? m.slice(0, 14) : m
  }

  // 使用源脚注：把当日花费按 provider/model 聚合成一行短标签。
  // 同一 provider 连续出现时只写一次，例：官方 v4-pro ¥1.60 · v4-flash ¥0.24
  function sourceFootnote(sp) {
    var list = sp && sp.sources
    if (!Array.isArray(list) || !list.length) return ''
    var parts = []
    var shown = 0
    var lastProvider = null
    for (var i = 0; i < list.length && shown < 3; i++) {
      var rec = list[i]
      var cost = Number(rec.cost) || 0
      if (cost <= 0) continue
      var prov = shortProvider(rec.provider)
      var mdl = shortModel(rec.model)
      var label = ''
      if (prov && prov !== lastProvider) label = prov + (mdl ? ' ' + mdl : '')
      else label = mdl
      if (!label) label = '未知源'
      lastProvider = prov || lastProvider
      parts.push(label + ' ' + fmtMoney(cost, 'CNY'))
      shown++
    }
    if (!parts.length) return ''
    var rest = list.length - shown
    if (rest > 0) parts.push('+' + rest)
    return parts.join(' · ')
  }

  function withTimer(rows) {
    var view = deps.pomodoro ? deps.pomodoro.snapshot() : null
    if (!view || !view.active) return rows
    var row = { text: view.label + ' ' + view.text, size: BUBBLE_SIZE, color: view.phase === 'focus' ? '#6555b8' : '#2f855a' }
    // 日程里放在台词前，保留最后一行给点击交互。
    if (settings.bubbleClock !== false) rows.splice(-1, 0, row)
    else rows.push(row)
    return rows
  }

  /**
   * 点击互动命中彩蛋后的固定内容：DeepSeek 账户「充值余额」（balance.recharge，
   * 不含赠送额度）。不是 total；金额来自 /state，Poll 刷新时同步更新，不会被定时收起。
   */
  function rechargePinLines() {
    var s = getState()
    var b = s && s.balance
    var hasBalance = !!(b && b.recharge !== null && b.recharge !== undefined && b.recharge !== '' && isFinite(Number(b.recharge)))
    var amount = hasBalance ? fmtMoney(b.recharge, b.currency) : '--'
    var prompt = normalizeRechargePinPrompt(bubblePinPrompt)
    // 金额放第一行并用 shrink 保持单行完整：即使字号很小，充值余额仍然直接完整可见。
    var rows = [{ text: amount, size: BUBBLE_SIZE_BIG, bold: true, shrink: true }]
    rows.push({ text: 'DeepSeek 账户充值余额', size: BUBBLE_SIZE, color: '#6b7280' })
    if (prompt) rows.push({ text: prompt, size: BUBBLE_SIZE, color: '#c0392b' })
    var hint = '点击气泡或 × 收起'
    if (!hasBalance) hint = '余额暂不可用 · ' + hint
    else if (b.ok !== true || b.stale) hint = '未刷新 · ' + hint
    rows.push({ text: hint, size: BUBBLE_SIZE - 4, color: '#6b7280' })
    return rows
  }

  /** 固定余额气泡的动态无障碍名称：含真实金额、自定义提示语与未刷新状态。 */
  function rechargePinAriaLabel() {
    var s = getState()
    var b = s && s.balance
    var hasBalance = !!(b && b.recharge !== null && b.recharge !== undefined && b.recharge !== '' && isFinite(Number(b.recharge)))
    var parts = ['DeepSeek 账户充值余额 ' + (hasBalance ? fmtMoney(b.recharge, b.currency) : '暂不可用')]
    var prompt = normalizeRechargePinPrompt(bubblePinPrompt)
    if (prompt) parts.push(prompt)
    if (hasBalance && (b.ok !== true || b.stale)) parts.push('余额未刷新')
    return parts.join('，') + '。点击气泡或右上角收起按钮关闭。'
  }

  /** 固定完成提示气泡：完整显示本轮完成文案，与固定余额气泡一样点击即可收起。 */
  function turnEndPinLines() {
    var rows = [{ text: bubblePinText, size: BUBBLE_SIZE, color: '#c0392b' }]
    rows.push({ text: '点击气泡或 × 收起', size: BUBBLE_SIZE - 4, color: '#6b7280' })
    return rows
  }

  /** 固定气泡的无障碍名称：按当前固定内容切换，避免把完成提示读成余额。 */
  function pinnedAriaLabel() {
    if (bubblePinKind === 'turn-complete') {
      return (bubblePinText ? bubblePinText + '。' : '') + '点击气泡或右上角收起按钮关闭。'
    }
    return rechargePinAriaLabel()
  }

  // 气泡内容：金额行最大，其余为小字辅助行（分级排版由 bubbleTiers 开关控制）
  function bubbleLines() {
    if (approval) {
      var workspace = approval.workspace === 'default-workspace' ? '默认工作区' : approval.workspace
      return [
        { text: normalizeApprovalPrompt(settings.approvalPrompt) + (approvalCount > 1 ? '（' + approvalCount + ' 项）' : ''), size: 22, bold: true },
        { text: [workspace, approval.session].filter(Boolean).join(' · '), size: 17, color: '#626b7a' },
        { text: summarizeApproval(approval), size: 19 },
      ]
    }
    // 固定显示的余额或完成提示：优先级低于审核提醒（审核结束后自动恢复），高于所有普通通知 / 点击台词。
    if (bubblePinned && bubbleMode === 'pin') {
      return bubblePinKind === 'turn-complete' ? turnEndPinLines() : rechargePinLines()
    }
    // 事件反馈期间**只显示反馈内容**，不掺余额/花费/峰谷
    if ((bubbleEventRows || bubbleEventText) && Date.now() < bubbleEventUntil) {
      if (bubbleEventRows) {
        return bubbleEventRows.map(function (r) {
          var tier = r.tier
          var size = r.size
          if (!size) size = tier === 'title' ? BUBBLE_SIZE + 6 : tier === 'number' ? BUBBLE_SIZE_BIG : tier === 'tag' ? BUBBLE_SIZE - 4 : BUBBLE_SIZE
          return {
            text: r.text,
            size: size,
            color: r.color || (tier === 'tag' ? '#6b7280' : ''),
            bold: r.bold === undefined ? (tier === 'title' || tier === 'number') : !!r.bold,
          }
        })
      }
      return [{ text: bubbleEventText, size: BUBBLE_SIZE }]
    }
    // 点击交互：复用完整信息气泡，对话放最后一行、常规字重，金额前加“余额”
    if (bubbleDialogText && Date.now() < bubbleDialogUntil) {
      var dialogRow = { text: bubbleDialogText, size: BUBBLE_SIZE, bold: false, color: '#c0392b' }
      if (settings.bubbleClock !== false) {
        var clockRows = clockLines()
        if (clockRows.length) clockRows[clockRows.length - 1] = dialogRow
        return withTimer(clockRows)
      }
      var info = infoLines()
      if (info.length && info[0].bold && info[0].size >= BUBBLE_SIZE_MID) {
        info[0] = { text: '余额 ' + info[0].text, size: info[0].size, bold: info[0].bold }
      }
      return withTimer(info).concat([dialogRow])
    }
    return withTimer(settings.bubbleClock !== false ? clockLines() : infoLines())
  }

  // 常规气泡（3.3 起）：时间 / 日期星期 / 距下班倒计时 / 阿米娅台词
  function clockLines() {
    var info = clockInfo(new Date(), deps.offwork ? deps.offwork() : '', settings.workSchedule)
    if (!bubbleQuote || (settings.workSchedule && settings.workSchedule.enabled && info.off && bubbleQuote.includes('下班'))) bubbleQuote = nextQuote()
    return [
      { text: info.time, size: BUBBLE_SIZE_BIG, bold: true },
      { text: info.date, size: BUBBLE_SIZE },
      { text: info.countdown, size: BUBBLE_SIZE, color: info.off ? '#2f855a' : '#6b7280' },
      { text: bubbleQuote, size: BUBBLE_SIZE, color: '#c0392b' },
    ]
  }

  function infoLines() {
    var rows = []
    var s = getState()
    var b = s && s.balance
    if (b && b.ok) {
      // 金额单独成行、放到最大字号；金额太长（如 ¥12345.67）时降一档，避免被折行
      var amountText = fmtMoney(b.total, b.currency)
      var amountSize = measureText(amountText, BUBBLE_SIZE_BIG, false, 1) > BUBBLE_MAX_W
        ? BUBBLE_SIZE_MID
        : BUBBLE_SIZE_BIG
      rows.push({ text: amountText, size: amountSize, bold: true })
      var hint = ''
      if (b.low) hint = '要花光了哦！'
      if (b.stale) hint = (hint ? hint + ' ' : '') + '未刷新'
      if (hint) rows.push({ text: hint, size: BUBBLE_SIZE, color: '#c0392b' })
    } else if (b && b.signedOut) {
      rows.push({ text: '博士还没有登录CLSR哦', size: BUBBLE_SIZE })
    } else {
      rows.push({ text: '嗯……余额数据还没同步', size: BUBBLE_SIZE })
    }
    if (s) {
      var sp = s.spend
      if (sp) {
        var parts = ['今天花掉 ' + fmtMoney(sp.today, 'CNY')]
        if (Number(sp.turnAmount) > 0) parts.push('本轮 ' + fmtMoney(sp.turnAmount, 'CNY'))
        rows.push({ text: parts.join(' · '), size: BUBBLE_SIZE })
        // 使用源脚注：同样字号、颜色压淡
        var foot = sourceFootnote(sp)
        if (foot) rows.push({ text: foot, size: BUBBLE_SIZE, color: '#6b7280' })
      }
      var peak = s.period === 'peak'
      var left = s.periodNextChangeAt ? Math.max(0, s.periodNextChangeAt - Date.now()) : null
      rows.push({
        text: (peak ? '峰时' : '谷时') + (left !== null ? ' 距' + (peak ? '谷时' : '峰时') + ' ' + hhmmss(left) : ''),
        size: BUBBLE_SIZE,
        color: peak ? '#c0392b' : '#2f855a',
      })
    }
    return rows
  }

  function placeBubble() {
    if (!bubbleEl || !pet.pos) return { tailCenter: bubbleW / 2, below: false }
    var s = size()
    var centerX = pet.pos.x + s.w / 2
    var margin = 8
    // 尾巴不放在正中：气泡主体朝屏幕内侧展开，尾巴落在宽度的 32% / 68% 处
    var ratio = centerX < window.innerWidth / 2 ? 0.32 : 0.68
    var left = Math.round(centerX - bubbleW * ratio)
    left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - bubbleW - margin))
    var gap = 2
    var aboveEdge = pet.pos.y - (deps.plateHeight ? deps.plateHeight('top') || 0 : 0)
    var belowTop = Math.round(pet.pos.y + s.h + gap + (deps.plateHeight ? deps.plateHeight('bottom') || 0 : 0))
    var aboveTop = Math.round(aboveEdge - bubbleH - gap)
    var maxTop = Math.max(margin, window.innerHeight - bubbleH - margin)
    var fitsAbove = aboveTop >= margin
    var fitsBelow = belowTop <= maxTop
    var top
    var below
    if (fitsAbove) {
      top = aboveTop
      below = false
    } else if (fitsBelow) {
      top = belowTop
      below = true
    } else {
      // 内容完整排版后仍比桌宠任一侧的空间高（极端长文/极小窗口）：保证整只气泡留在视口内，
      // 选空间更大的一侧贴边放置，必要时允许暂时盖住桌宠，而不是裁掉文字。
      var roomAbove = Math.max(0, aboveEdge - margin)
      var roomBelow = Math.max(0, window.innerHeight - belowTop + gap - margin)
      below = roomBelow > roomAbove
      top = Math.max(margin, Math.min(maxTop, below ? belowTop : aboveTop))
    }
    bubbleEl.style.left = left + 'px'
    bubbleEl.style.top = top + 'px'
    // 弹出动画的轴心：在桌宠上方时用底边，翻到下方时用顶边
    bubbleEl.style.transformOrigin = below ? 'center top' : 'center bottom'
    // 尾巴仍然指向桌宠中心；气泡被夹到边缘时跟着偏移，但保证不贴边
    var tw = bubbleTailW
    var tailCenter = Math.min(
      Math.max(tw / 2 + 8, centerX - left),
      Math.max(tw / 2 + 8, bubbleW - tw / 2 - 8),
    )
    return { tailCenter: tailCenter, below: below }
  }

  function refreshBubble() {
    if (!bubbleActive) return
    if (!pet.pos) return
    ensureBubble()
    if (alarm && !approval) return renderAlarm()
    var lines = bubbleLines()
    // 1) 先按占位尾巴量出尺寸；2) 用真实尺寸判定上下/左右；3) 用正确尾巴重画再落位
    renderBubble(lines, 0, false)
    var pos = placeBubble()
    renderBubble(lines, pos.tailCenter, pos.below)
    placeBubble()
  }

  // 拖动时气泡跟着桌宠走：只更新位置与外框，不重新折行/不重建文字
  // （与 refreshBubble 分开，避免每帧 measureText 造成拖拽掉帧）
  var bubbleFollowRaf = 0
  function followBubble() {
    if (!bubbleShown || !bubbleEl || !pet.pos) return
    if (alarm && !approval) return
    if (bubbleFollowRaf) return
    bubbleFollowRaf = requestAnimationFrame(function () {
      bubbleFollowRaf = 0
      if (!bubbleShown || !bubbleEl || !pet.pos) return
      var pos = placeBubble()
      // 尾巴指向/上下翻转发生变化时才重画外框
      if (pos.tailCenter !== bubbleTailCenter || pos.below !== bubbleTailUp) {
        bubbleTailCenter = pos.tailCenter
        bubbleTailUp = !!pos.below
        drawBubbleFrame()
      }
    })
  }

  // 气泡显隐动画：像从桌宠头顶"冒"出来（底部为轴心），带一点回弹
  var bubbleShown = false
  function popBubbleIn() {
    if (!bubbleEl) return
    if (bubbleExitTimer) { clearTimeout(bubbleExitTimer); bubbleExitTimer = 0 }
    bubbleEl.style.display = 'block'
    bubbleEl.style.opacity = '1'
    try { bubbleEl.getAnimations().forEach(function (a) { a.cancel() }) } catch (err) {}
    try {
      bubbleEl.animate([
        { opacity: 0, transform: 'scale(.62,.7) translateY(10px)' },
        { opacity: 1, transform: 'scale(1.06,1.03) translateY(-2px)', offset: 0.62 },
        { opacity: 1, transform: 'scale(.98,1.01) translateY(1px)', offset: 0.8 },
        { opacity: 1, transform: 'scale(1,1) translateY(0)' },
      ], { duration: 320, easing: 'cubic-bezier(.22,1.5,.36,1)', fill: 'forwards' })
    } catch (err) {}
  }

  function popBubbleOut() {
    if (!bubbleEl) return
    syncBubbleInteraction(false, false)
    clearBubbleLiveRegion()
    var outAnimation = null
    try {
      bubbleEl.getAnimations().forEach(function (a) { a.cancel() })
      outAnimation = bubbleEl.animate([
        { opacity: 1, transform: 'scale(1,1)' },
        { opacity: 0, transform: 'scale(.92,.94) translateY(4px)' },
      ], { duration: 180, easing: 'ease-in', fill: 'forwards' })
    } catch (err) {}
    bubbleEl.style.opacity = '0'
    function finishExit() {
      if (!bubbleEl || bubbleShown) return
      if (bubbleExitTimer) { clearTimeout(bubbleExitTimer); bubbleExitTimer = 0 }
      bubbleEl.style.display = 'none'
      try { bubbleEl.getAnimations().forEach(function (a) { a.cancel() }) } catch (err) {}
    }
    if (outAnimation && typeof outAnimation.addEventListener === 'function') {
      outAnimation.addEventListener('finish', finishExit)
    } else if (!outAnimation) {
      finishExit()
      return
    }
    bubbleExitTimer = setTimeout(finishExit, 260)
  }

  function textOf(content) {
    if (Array.isArray(content)) {
      return content.map(function (row) { return row && row.text ? row.text : '' }).join('')
    }
    if (content && typeof content === 'object' && content.text) return content.text
    return typeof content === 'string' ? content : ''
  }

  function textLength(content) {
    return Array.from(textOf(content).replace(/\s/g, '')).length
  }

  function eventDuration(content, explicitMs) {
    if (explicitMs !== undefined && explicitMs !== null) return explicitMs
    var voiceMs = deps.voiceDuration ? deps.voiceDuration(textOf(content)) : 0
    if (voiceMs > 0) return Math.max(BUBBLE_MIN_MS, voiceMs + 2000)
    var chars = textLength(content)
    var byChars = chars > 0 ? chars * BUBBLE_CHAR_MS : 0
    return Math.max(BUBBLE_MIN_MS, byChars)
  }

  function clearAutoHideTimers() {
    if (bubbleHideTimer) { clearTimeout(bubbleHideTimer); bubbleHideTimer = 0 }
    if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
  }

  function clearBubbleLiveRegion() {
    bubbleLiveText = ''
    if (bubbleLiveEl) bubbleLiveEl.textContent = ''
  }

  /** 审核提醒结束后，把仍处于固定状态的余额或完成提示气泡恢复显示。 */
  function restorePinnedBubble() {
    if (!bubbleActive || !bubbleEl || !bubblePinned || !bubblePinKind || !settings.bubble) return false
    clearAutoHideTimers()
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleMode = 'pin'
    refreshBubble()
    bubbleShown = true
    popBubbleIn()
    return true
  }

  function showBubble(eventText, eventMs) {
    if (!bubbleActive || !settings.bubble || approval || bubblePinned || alarm) return
    ensureFont()
    var wasVisible = bubbleShown
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    // 每次重新弹出（含点击=无参调用）就换一句台词
    bubbleQuote = nextQuote()
    var ms = eventDuration(eventText, eventMs)
    if (Array.isArray(eventText)) {
      bubbleEventRows = eventText
      bubbleEventText = ''
      bubbleEventUntil = Date.now() + ms
      bubbleMode = 'event'
    } else if (eventText) {
      bubbleEventText = eventText
      bubbleEventRows = null
      bubbleEventUntil = Date.now() + ms
      bubbleMode = 'event'
    } else {
      bubbleMode = 'info'
    }
    refreshBubble()
    bubbleShown = true
    // 新内容才重新"弹"一次；只是刷新数字时不打断动画
    if (!wasVisible || eventText) popBubbleIn()
    else bubbleEl.style.opacity = '1'
    clearTimeout(bubbleHideTimer)
    bubbleHideTimer = 0
    // ⚠️ 事件气泡到"文字过期"就收起，**不能**拖到 5.2s：
    //    否则过期后内容会回落成余额/花费，看起来像"思考中突然弹余额"。
    var hideIn = bubbleMode === 'event'
      ? Math.max(700, bubbleEventUntil - Date.now())
      : BUBBLE_HIDE_MS
    bubbleHideTimer = setTimeout(function () {
      bubbleHideTimer = 0
      if (!bubbleShown || bubbleMode === 'pin') return
      if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
      bubbleShown = false
      popBubbleOut()
    }, hideIn)
    if (!bubbleTickTimer) {
      bubbleTickTimer = setInterval(function () {
        if (!bubbleShown) {
          clearInterval(bubbleTickTimer); bubbleTickTimer = 0
          return
        }
        // 事件文字已过期 → 直接收气泡（不显示常规内容）
        if (bubbleMode === 'event' && Date.now() > bubbleEventUntil) {
          clearInterval(bubbleTickTimer); bubbleTickTimer = 0
          bubbleShown = false
          popBubbleOut()
          return
        }
        refreshBubble()
      }, 1000)
    }
  }

  function showDialog(text, eventMs) {
    if (!bubbleActive || !settings.bubble || !text || approval || bubblePinned || alarm) return
    ensureFont()
    var wasVisible = bubbleShown
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = String(text)
    bubbleDialogUntil = Date.now() + eventDuration(text, eventMs)
    bubbleMode = 'dialog'
    refreshBubble()
    bubbleShown = true
    if (!wasVisible) popBubbleIn()
    else bubbleEl.style.opacity = '1'
    clearTimeout(bubbleHideTimer)
    bubbleHideTimer = 0
    var hideIn = Math.max(1200, bubbleDialogUntil - Date.now())
    bubbleHideTimer = setTimeout(function () {
      bubbleHideTimer = 0
      if (bubblePinned || bubbleMode !== 'dialog' || !bubbleShown) return
      bubbleShown = false
      popBubbleOut()
      if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
    }, hideIn)
    if (!bubbleTickTimer) {
      bubbleTickTimer = setInterval(function () {
        if (!bubbleShown) {
          clearInterval(bubbleTickTimer); bubbleTickTimer = 0
          return
        }
        if (bubbleMode === 'dialog' && Date.now() > bubbleDialogUntil) {
          bubbleShown = false
          popBubbleOut()
          clearInterval(bubbleTickTimer); bubbleTickTimer = 0
          return
        }
        refreshBubble()
      }, 1000)
    }
  }

  function extendDuration(ms) {
    var extra = Number(ms)
    if (!bubbleShown || bubblePinned || !isFinite(extra) || extra <= 0) return
    var until
    if (bubbleMode === 'event') {
      bubbleEventUntil = Math.max(bubbleEventUntil, Date.now() + extra)
      until = bubbleEventUntil
    } else if (bubbleMode === 'dialog') {
      bubbleDialogUntil = Math.max(bubbleDialogUntil, Date.now() + extra)
      until = bubbleDialogUntil
    } else {
      return
    }
    clearTimeout(bubbleHideTimer)
    bubbleHideTimer = setTimeout(function () {
      bubbleHideTimer = 0
      if (bubblePinned) return
      bubbleShown = false
      popBubbleOut()
      if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
    }, Math.max(700, until - Date.now()))
  }

  /** 点击互动命中彩蛋：固定显示 DeepSeek 账户充值余额，直到点按气泡或关闭气泡。 */
  function pinRecharge(prompt) {
    if (!bubbleActive || !settings.bubble || approval || alarm) return false
    var s = getState()
    var b = s && s.balance
    if (!(b && b.ok === true && b.recharge !== null && b.recharge !== undefined && b.recharge !== '' && isFinite(Number(b.recharge)))) return false
    ensureFont()
    var alreadyPinned = bubblePinned && bubbleShown && bubbleMode === 'pin' && bubblePinKind === 'recharge'
    bubblePinned = true
    bubblePinKind = 'recharge'
    bubblePinPrompt = normalizeRechargePinPrompt(prompt === undefined ? settings.rechargePinPrompt : prompt)
    bubblePinText = ''
    bubblePendingTurnEnd = ''
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleMode = 'pin'
    clearAutoHideTimers()
    refreshBubble()
    bubbleShown = true
    if (!alreadyPinned) popBubbleIn()
    else bubbleEl.style.opacity = '1'
    return true
  }

  /** 立即固定显示一条完成提示（调用方确保当前没有审核提醒）。 */
  function showTurnEndPin(text) {
    ensureFont()
    var alreadyPinned = bubblePinned && bubbleShown && bubbleMode === 'pin' && bubblePinKind === 'turn-complete'
    bubblePinned = true
    bubblePinKind = 'turn-complete'
    bubblePinText = text
    bubblePinPrompt = ''
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    bubbleMode = 'pin'
    clearAutoHideTimers()
    refreshBubble()
    bubbleShown = true
    if (!alreadyPinned) popBubbleIn()
    else bubbleEl.style.opacity = '1'
  }

  /** 每轮完成通知与充值余额一样固定显示，直到用户点击气泡或 × 收起。 */
  function pinTurnComplete(text) {
    if (!bubbleActive || !settings.bubble || typeof text !== 'string') return false
    var message = text.trim()
    if (!message) return false
    // 审核提醒优先；期间到达的最新完成通知暂存，待审核关闭后继续固定展示。
    if (approval || alarm) {
      bubblePendingTurnEnd = message
      return true
    }
    showTurnEndPin(message)
    return true
  }

  function showApproval(request, count) {
    if (!bubbleActive) return
    if (!request || !settings.bubble) {
      if (!approval) return
      approval = null
      approvalCount = 0
      if (!settings.bubble) {
        hideBubble()
        return
      }
      if (alarm) {
        presentAlarm()
        return
      }
      // 审核期间完成的轮次优先继续固定展示（覆盖旧固定气泡）；否则恢复原有固定气泡；都没有则收起。
      if (bubblePendingTurnEnd) {
        var pendingText = bubblePendingTurnEnd
        bubblePendingTurnEnd = ''
        showTurnEndPin(pendingText)
        return
      }
      if (restorePinnedBubble()) return
      hideBubble()
      return
    }
    var changed = !approval || approval.id !== request.id
    if (!changed && approvalCount === count) return
    // 审核优先：先暂停提醒的自动收起计时，警报内容保留到审核结束再恢复。
    cancelAlarmTimer()
    // 审核提醒临时借用气泡：只清掉普通事件/点击台词与自动收起的定时器，不清 bubblePinned。
    clearAutoHideTimers()
    bubbleEventRows = null
    bubbleEventText = ''
    bubbleEventUntil = 0
    bubbleDialogText = ''
    bubbleDialogUntil = 0
    approval = request
    approvalCount = count
    bubbleMode = 'approval'
    refreshBubble()
    bubbleShown = true
    popBubbleIn()
  }

  function dispose() {
    cancelAlarmTimer()
    alarm = null
    hideBubble()
    if (bubbleFollowRaf) { cancelAnimationFrame(bubbleFollowRaf); bubbleFollowRaf = 0 }
    if (bubbleHideTimer) { clearTimeout(bubbleHideTimer); bubbleHideTimer = 0 }
    if (bubbleTickTimer) { clearInterval(bubbleTickTimer); bubbleTickTimer = 0 }
    if (bubbleExitTimer) { clearTimeout(bubbleExitTimer); bubbleExitTimer = 0 }
    if (bubbleEl && bubbleEl.parentNode) bubbleEl.parentNode.removeChild(bubbleEl)
    bubbleEl = null
    bubbleTextEl = null
    bubbleCloseBtn = null
    bubbleLiveEl = null
    bubbleLiveText = ''
    bubbleTailEl = null
    bubbleSvg = null
    alarmButton = null
  }

  function setOffwork() {
    bubbleQuote = nextQuote()
    if (bubbleShown) refreshBubble()
  }

  function hideNormal() {
    if (alarm && !approval) return
    hideBubble()
    presentAlarm()
  }

  return {
    alarm: showAlarm, dismissAlarm: dismissAlarm,
    show: showBubble, dialog: showDialog, pinRecharge: pinRecharge, pinTurnComplete: pinTurnComplete, approval: showApproval,
    setOffwork: setOffwork, extend: extendDuration, refresh: refreshBubble, follow: followBubble,
    hide: hideNormal, setEnabled: setBubbleEnabled, dispose: dispose,
    isShown: function () { return bubbleShown },
    isPinned: function () { return bubblePinned },
  }
}
