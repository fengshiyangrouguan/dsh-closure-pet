// 作息按设备本地时间、周一到周日排列。旧配置没有 workSchedule 时仍用 offwork。
export const OFFWORK_DEFAULT = '17:30'
export const OFFWORK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
export const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const PERIODS = ['上午', '下午', '晚上']

export function weekday(date) {
  return (date.getDay() + 6) % 7
}

export function minutes(time) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}

export function initialSchedule(offwork) {
  const end = OFFWORK_RE.test(offwork) && offwork > '14:00' ? offwork : OFFWORK_DEFAULT
  return {
    enabled: false,
    days: WEEKDAYS.map((_, i) => [
      { enabled: i < 5, start: '09:00', end: '12:00' },
      { enabled: i < 5, start: '14:00', end },
      { enabled: false, start: '19:00', end: '21:00' },
    ]),
  }
}

export function dayError(day) {
  let previous = ''
  for (const [i, slot] of day.entries()) {
    if (!slot.enabled) continue
    if (!OFFWORK_RE.test(slot.start) || !OFFWORK_RE.test(slot.end)) return '请补全' + PERIODS[i] + '的起止时间'
    if (slot.start >= slot.end) return PERIODS[i] + '的结束时间须晚于开始时间，暂不支持跨天'
    if (slot.start < previous) return PERIODS[i] + '的开始时间不能早于上一段的结束时间'
    previous = slot.end
  }
  return ''
}

// 只接受完整的一周。无效数据回退到原配置，避免部分覆盖后改变其他天的作息。
export function normalizeSchedule(raw, base = null) {
  if (typeof raw?.enabled !== 'boolean' || !Array.isArray(raw.days) || raw.days.length !== 7) return base
  const days = []
  for (const day of raw.days) {
    if (!Array.isArray(day) || day.length !== 3) return base
    const slots = []
    for (const slot of day) {
      if (typeof slot?.enabled !== 'boolean' || typeof slot.start !== 'string' || typeof slot.end !== 'string'
        || !OFFWORK_RE.test(slot.start) || !OFFWORK_RE.test(slot.end)) return base
      slots.push({ enabled: slot.enabled, start: slot.start, end: slot.end })
    }
    if (dayError(slots)) return base
    days.push(slots)
  }
  return { enabled: raw.enabled, days }
}

export function endLabel(day, index) {
  if (!day.slice(index + 1).some(slot => slot.enabled)) return '下班'
  return index === 0 ? '午休' : '晚休'
}
