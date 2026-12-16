// dsh-closure-pet — 气泡里的时间文案（纯函数，无 DOM 依赖）
//
// 常规气泡 = 当前时间 / 日期+星期 / 距下班倒计时 / 一句阿米娅台词。
// 这里只产出文案与状态，字号与颜色由 ui/bubble.js 决定。

import { OFFWORK_DEFAULT, OFFWORK_RE, weekday, endLabel, minutes } from '../shared/work-schedule.js'
export { OFFWORK_DEFAULT }

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

// 台词池：偏日常、可爱，贴合「阿米娅在陪博士上班」的氛围。
export const QUOTES = [
  '博士，今天也辛苦了～',
  '阿米娅在呢，有事随时叫我！',
  '再忙也要记得喝水哦。',
  '罗德岛今日也在正常运转！',
  '还有一会儿就下班啦，坚持一下！',
  '要是累了，就把事情交给明天的自己吧。',
  '阿米娅把今天的进度都记好了。',
  '博士的桌面，我来守护！',
  '别忘了伸个懒腰呀。',
  '今天的博士也很努力呢。',
  '要不要先吃点东西再继续？',
  '文件已经排好队等你啦。',
  '深呼吸——然后继续！',
  '我把灯光调亮了一点点，看得清吗？',
  '嘿嘿，被博士发现我在偷看时间了。',
]

export function pad2(n) {
  var v = Number(n) || 0
  return (v < 10 ? '0' : '') + v
}

/** 'HH:MM' -> 当天分钟数；非法返回 null */
export function parseOffwork(text) {
  var m = OFFWORK_RE.exec(String(text || ''))
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

/** 分钟数 -> '01 时 45 分' */
export function spanText(minutes) {
  var total = Math.max(0, Math.round(Number(minutes) || 0))
  var hours = Math.floor(total / 60)
  var mins = total % 60
  if (!hours) return mins + ' 分'
  return pad2(hours) + ' 时 ' + pad2(mins) + ' 分'
}

// 日程气泡和常驻挂牌共用同一个目标，分别按分钟和秒排版。
function until(label, target, now, off) {
  const remaining = minutes(target) - now
  return { off, label, target, remaining, countdown: label + ' 还有 ' + spanText(remaining) }
}

function scheduleInfo(day, now) {
  const last = day.filter(slot => slot.enabled).at(-1)
  if (!last) return { off: true, offwork: '', countdown: '今天休息，好好放松吧～' }
  const offwork = last.end
  let started = false
  for (const [i, slot] of day.entries()) {
    if (!slot.enabled) continue
    if (now < minutes(slot.start)) {
      const label = started ? (i === 2 ? '距晚班' : '距下午上班') : '距上班'
      return { offwork, ...until(label, slot.start, now, true) }
    }
    if (now < minutes(slot.end)) {
      const label = endLabel(day, i)
      return { offwork, ...until('距' + label, slot.end, now, false) }
    }
    started = true
  }
  return { off: true, offwork, countdown: '今天已经下班啦，早点休息~' }
}

/**
 * 气泡时间信息。offworkText 非法时回落到 17:30。
 * @param {Date} now
 * @param {string} offworkText 'HH:MM'
 * @param {object} [schedule] 已归一化的每周作息
 */
export function clockInfo(now, offworkText, schedule) {
  var d = now instanceof Date ? now : new Date()
  var off = parseOffwork(offworkText)
  if (off === null) off = parseOffwork(OFFWORK_DEFAULT)
  var cur = d.getHours() * 60 + d.getMinutes()
  const offwork = pad2(Math.floor(off / 60)) + ':' + pad2(off % 60)
  const status = schedule?.enabled ? scheduleInfo(schedule.days[weekday(d)], cur)
    : off > cur ? { offwork, ...until('距下班', offwork, cur, false) }
    : { offwork, off: true, countdown: '今天已经下班啦，早点休息~' }
  var info = {
    time: pad2(d.getHours()) + ':' + pad2(d.getMinutes()),
    date: (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()],
    ...status,
  }
  return info
}

var quoteIndex = -1

/** 顺序轮换台词（保证每条都会轮到） */
export function nextQuote() {
  quoteIndex = (quoteIndex + 1) % QUOTES.length
  return QUOTES[quoteIndex]
}

export function resetQuotes() { quoteIndex = -1 }
