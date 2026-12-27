import test from 'node:test'
import assert from 'node:assert/strict'

import { wrapText, wrapParagraph, canStartLine } from '../assets/src/ui/text-wrap.js'

// 测试专用的简化测量：中文按一个字宽，英文数字按半个字宽，其它符号按半个字宽。
function measure(s) {
  let n = 0
  for (const ch of Array.from(s)) {
    if (/[\u2e80-\uffff]/u.test(ch)) n += 24
    else if (/[A-Za-z0-9]/.test(ch)) n += 14
    else n += 12
  }
  return n
}

const flat = (lines) => lines.join('').replace(/\s/g, '')
const originalFlat = (s) => String(s).replace(/\s/g, '')

function assertClean(text, maxWidth) {
  const lines = wrapText(text, maxWidth, measure)
  assert.equal(flat(lines), originalFlat(text), '换行不能丢字/改字')
  for (let i = 0; i < lines.length; i++) {
    const first = Array.from(lines[i]).find((ch) => !/\s/.test(ch))
    if (first) assert.equal(canStartLine(first), true, `第 ${i + 1} 行以标点/符号开头：${JSON.stringify(lines[i])}；宽度 ${maxWidth}；原文 ${JSON.stringify(text)}；全部行 ${JSON.stringify(lines)}`)
  }
  return lines
}

test('中文对话换行：逗号、句号、感叹号、问号、顿号等不落行首', () => {
  const text = '博士！工作完成了！一共消费¥0.12，欢迎下次光临哦~这是很长的一句话，用来验证逗号句号感叹号问号、顿号以及分号冒号都不能出现在换行后的行首。'
  for (const width of [72, 96, 120, 144, 180, 240, 288, 360, 420]) assertClean(text, width)
  const lines = assertClean(text, 144)
  assert.ok(lines.length >= 4)
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) assert.equal(/^[，。！？、；：,.!?;:~]/.test(lines[i]), false)
  }
})

test('括号与引号：开括号/开引号不留行尾，闭括号/闭引号不落行首', () => {
  const text = '这是带括号（示例说明）和“引用内容”的句子，还有《书名号》以及【方括号】。'
  for (const width of [80, 110, 130, 160, 200, 260]) {
    const lines = assertClean(text, width)
    for (const line of lines) {
      assert.equal(/[（“‘《【(\[]$/.test(line), false, '开括号/开引号不应挂在行尾：' + line)
    }
  }
})

test('英文标点与单词：不在标点前断行，并优先保持英文单词完整', () => {
  const text = 'Hello world, this is a test sentence with punctuation! Another sentence? Yes.'
  for (const width of [90, 120, 170, 220]) assertClean(text, width)
  const lines = assertClean(text, 170)
  assert.ok(lines.some((line) => line.includes('Hello')))
  assert.equal(lines.some((line) => /^[,!?.;:]/.test(line)), false)
  // 单个超长“单词”没有空格可断时，必须退化为按字符断行而不是截断。
  const longWord = 'supercalifragilisticexpialidocious'
  const broken = assertClean(longWord, 72)
  assert.ok(broken.length > 1)
})

test('显式换行后的行首标点会并回上一行，不丢内容', () => {
  const text = '第一行\n，第二行不应该以标点开头！'
  const lines = assertClean(text, 120)
  assert.equal(lines[0], '第一行，')
  assert.ok(lines[1].startsWith('第二行不应'))
  assert.equal(flat(lines), originalFlat(text))
  const second = assertClean('第一行，\n！第二行问号也不应该出现在行首。', 144)
  assert.equal(second[0], '第一行，！')
  assert.ok(second[1].startsWith('第二行'))
  const acrossBlank = assertClean('第一行\n\n，第二行', 144)
  assert.equal(acrossBlank[0], '第一行，')
  assert.equal(acrossBlank[1], '')
  assert.equal(acrossBlank[2], '第二行')
  const acrossManyBlanks = assertClean('开头\n\n\n！结尾', 1000)
  assert.equal(acrossManyBlanks[0], '开头！')
  assert.deepEqual(acrossManyBlanks.slice(1), ['', '', '结尾'])
})

test('显式换行与空行：段落边界保留，行数只由宽度决定', () => {
  assert.deepEqual(wrapText('第一行\n第二行', 1000, measure), ['第一行', '第二行'])
  assert.deepEqual(wrapText('第一行\n\n第三行', 1000, measure), ['第一行', '', '第三行'])
  assert.deepEqual(wrapParagraph('', 100, measure), [''])
})

test('模糊测试：随机中文/标点/英文/空格/emoji 在多种宽度下不丢字且每行不以标点开头', () => {
  let seed = 0x12345678
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000 }
  const pool = Array.from('博士工作完成了欢迎下次光临测试内容自动换行金额余额祝福。，！？；：、（）【】《》“”‘’…—～¥~ ABCXYZabcxyz0123456789')
  for (let round = 0; round < 120; round++) {
    let s = ''
    const n = 8 + Math.floor(rnd() * 100)
    for (let i = 0; i < n; i++) {
      s += pool[Math.floor(rnd() * pool.length)]
      if (rnd() < 0.015) s += '\n'
    }
    // 标点挂在文本最开头的情况无上一字可依，先跳过；其余任何位置都不能落新行行首。
    const first = Array.from(s).find((ch) => !/\s/.test(ch))
    if (!canStartLine(first)) continue
    for (const width of [60, 84, 108, 144, 200, 288, 420]) assertClean(s, width)
  }
})
