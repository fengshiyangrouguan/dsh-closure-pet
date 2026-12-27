// dsh-closure-pet — 气泡自动换行（纯函数）
//
// 目标：内容只按可用宽度折行，不截断、不滚动；自动换行时把标点/符号视作“黏着”字符，
// 不允许它们出现在新行行首（并把开括号、开引号留在后一行，避免行尾悬空）。
// 这里的「标点」采用 Unicode P/S 类别：中文标点、英文标点、引号、括号、省略号、破折号、
// 货币符号、常见表情符号等都算；原文第一行/显式换行本身以标点开头的情况不可能重排，保持原文。

const PUNCT_OR_SYMBOL = /[\p{P}\p{S}]/u
const OPENING_PUNCT = new Set(Array.from('（〔［｛〈《「『【〖〘〚“‘\'"([{'))
const WORD_CHAR = /[A-Za-z0-9_]/
const SPACE_CHAR = /\s/u

/** 该字符能否成为新行可见的第一个字符。 */
export function canStartLine(ch) {
  return !!ch && !PUNCT_OR_SYMBOL.test(ch)
}

function isWordChar(ch) {
  return !!ch && WORD_CHAR.test(ch)
}

function isOpening(ch) {
  return !!ch && OPENING_PUNCT.has(ch)
}

/**
 * 把一个连续段落（不含换行）按测量函数折行。
 * @param {string} text
 * @param {number} maxWidth 可用文本宽度（px）
 * @param {(text:string)=>number} measure 测量一段文本在屏幕上的实际宽度
 * @returns {string[]}
 */
export function wrapParagraph(text, maxWidth, measure) {
  let tokens = Array.from(String(text))
  const lines = []
  let firstLine = true

  while (tokens.length) {
    // 自动换行后的新行不留前导空白（原文第一行原样保留）。
    if (!firstLine) {
      while (tokens.length && SPACE_CHAR.test(tokens[0])) tokens.shift()
      if (!tokens.length) break
    }
    let cur = []
    let overflowIndex = -1
    for (let i = 0; i < tokens.length; i++) {
      const ch = tokens[i]
      if (!cur.length) { cur.push(ch); continue }
      if (measure(cur.join('') + ch) <= maxWidth + 0.01) {
        cur.push(ch)
      } else {
        overflowIndex = i
        break
      }
    }
    if (overflowIndex < 0) {
      lines.push(cur.join(''))
      break
    }

    const nextChar = tokens[overflowIndex]
    // 从最靠后的可行断点开始向前回退：下一行首个可见字符不能是标点/符号，
    // 当前行末不能是开引号/开括号。空格不显示，所以透视它后面的第一个可见字符。
    function invalidBoundary(boundary) {
      let j = boundary
      while (j < cur.length && SPACE_CHAR.test(cur[j])) j++
      let after = j < cur.length ? cur[j] : ''
      if (!after) {
        // 边界后的空白会在下一轮作为行首空白去掉，因此要继续透视到后面的第一个可见字符。
        let t = overflowIndex
        while (t < tokens.length && SPACE_CHAR.test(tokens[t])) t++
        after = t < tokens.length ? tokens[t] : ''
      }
      if (after && !canStartLine(after)) return true
      if (isOpening(cur[boundary - 1])) return true
      return false
    }

    let k = cur.length
    while (k > 0 && invalidBoundary(k)) k--

    // 尽量不拆开英文单词/数字；单词长于整行时保留按字符断行的兜底。
    if (k > 0) {
      const before = cur[k - 1]
      const after = k < cur.length ? cur[k] : nextChar
      if (isWordChar(before) && isWordChar(after)) {
        let j = k
        while (j > 0 && isWordChar(cur[j - 1])) j--
        if (j > 0) {
          k = j
          while (k > 0 && invalidBoundary(k)) k--
        }
      }
    }

    if (k <= 0) {
      // 极端窄宽度：宁可让本行略超出测量上限，也不能把标点丢到下一行行首。
      cur.push(nextChar)
      let j = overflowIndex + 1
      // 连续标点（例如 》~、……）必须一起留在本行，否则下一行仍会以标点开头。
      // 标点前的空白也不能把它单独推到下一行行首：跳过空白后若仍是标点，连空白一起留在本行。
      while (j < tokens.length) {
        if (!canStartLine(tokens[j])) {
          cur.push(tokens[j])
          j++
          continue
        }
        let k2 = j
        while (k2 < tokens.length && SPACE_CHAR.test(tokens[k2])) k2++
        if (k2 > j && k2 < tokens.length && !canStartLine(tokens[k2])) {
          cur.push(...tokens.slice(j, k2))
          j = k2
          continue
        }
        break
      }
      lines.push(cur.join(''))
      tokens = tokens.slice(j)
    } else if (k < cur.length) {
      lines.push(cur.slice(0, k).join(''))
      tokens = cur.slice(k).concat(tokens.slice(overflowIndex))
    } else {
      lines.push(cur.join(''))
      tokens = tokens.slice(overflowIndex)
    }
    firstLine = false
  }

  return lines.length ? lines : ['']
}

/**
 * 折行入口（支持显式换行）。显式换行后若紧跟标点，会把标点并回上一行结尾，
 * 这样即使文本被手动插入换行，也不会出现新行以标点开头。
 */
export function wrapText(text, maxWidth, measure) {
  const parts = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n')
  for (let i = 1; i < parts.length; i++) {
    let chars = Array.from(parts[i])
    let leading = ''
    while (chars.length && SPACE_CHAR.test(chars[0])) leading += chars.shift()
    let moved = ''
    while (chars.length && !canStartLine(chars[0])) moved += chars.shift()
    if (moved) {
      // 向后找最近的非空上一段：中间隔着空行时，不能让标点落到空行这一“行首”。
      let target = i - 1
      while (target >= 0 && !parts[target].trim()) target--
      if (target >= 0) {
        parts[target] += moved
        // 保留原文的缩进空白，只把句首标点并回上一个非空行。
        parts[i] = leading + chars.join('')
      } else {
        // 整段原文一开始就是标点且前面没有任何可承接的文字，已无法重排，只能保持原样。
        parts[i] = leading + moved + chars.join('')
      }
    }
  }
  const out = []
  for (const part of parts) out.push(...wrapParagraph(part, maxWidth, measure))
  return out.length ? out : ['']
}
