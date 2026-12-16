import { WEEKDAYS, PERIODS, weekday, dayError, minutes, endLabel, initialSchedule, OFFWORK_DEFAULT } from '../shared/work-schedule.js'

const styles = `
.cl-week {
  --line: var(--dsh-border, rgba(130,132,150,.32));
  --tint: rgba(122,119,230,.12);
  --accent: #6863d7;
  margin: 22px 0; padding: 16px; border: 1px solid var(--line); border-radius: 14px;
  font-size: 13px; font-variant-numeric: tabular-nums; container-type: inline-size;
}
.cl-week button, .cl-week input { font: inherit; color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; cursor: pointer; }
.cl-week button:hover:not(:disabled) { background: var(--tint); border-color: #8984ef; }
.cl-week :focus-visible { outline: 2px solid #8984ef; outline-offset: 2px; }
.cl-week button:disabled { opacity: .45; cursor: default; }
.cl-week .cw-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.cl-week h3 { font-size: 16px; margin: 0; }
.cl-week small { font-size: 12px; opacity: .7; }
.cl-week .cw-mode { display: inline-flex; border-radius: 10px; padding: 3px; background: rgba(132,132,160,.11); }
.cl-week .cw-mode button { border: none; padding: 5px 12px; }
.cl-week .cw-mode button[aria-pressed=true], .cl-week button.cw-primary { background: var(--accent); color: white; box-shadow: none; }
.cl-week .cw-mode button[aria-pressed=true]:hover, .cl-week button.cw-primary:hover:not(:disabled) { background: #5853bd; }
.cl-week .cw-single { margin-top: 12px; }
.cl-week .cw-single .cw-clock { width: 140px; }
.cl-week .cw-days { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); gap: 6px; margin: 16px 0 12px; }
.cl-week .cw-days button { padding: 8px 0; display: grid; justify-items: center; gap: 5px; font-weight: 500; }
.cl-week .cw-days span { font-size: 11px; opacity: .7; font-weight: normal; }
.cl-week button[aria-pressed=true] { border-color: #8984ef; background: var(--tint); box-shadow: inset 0 0 0 1px #8984ef; }
.cl-week .cw-slot { display: grid; grid-template-columns: minmax(80px,1fr) minmax(240px,1.8fr) 68px; gap: 12px; align-items: center; padding: 11px 0; border-bottom: 1px solid var(--line); }
.cl-week .cw-slot label { display: flex; align-items: center; gap: 9px; cursor: pointer; font-weight: 500; }
.cl-week input[type=checkbox] { width: 16px; height: 16px; accent-color: var(--accent); margin: 0; }
.cl-week .cw-times { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; }
.cl-week .cw-clock { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; min-width: 0; font-size: 14px; border: 1px solid var(--line); border-radius: 8px; position: relative; }
.cl-week .cw-clock::after { content: ''; position: absolute; right: 9px; top: 50%; width: 11px; height: 11px; transform: translateY(-50%); border: 1px solid currentColor; border-radius: 50%; background: linear-gradient(currentColor,currentColor) 5px 2px / 1px 4px no-repeat, linear-gradient(currentColor,currentColor) 5px 5px / 3px 1px no-repeat; opacity: .7; pointer-events: none; }
.cl-week .cw-clock[aria-disabled=true] { opacity: .45; }
.cl-week .cw-clock select { appearance: none; box-sizing: border-box; width: 100%; min-width: 0; padding: 7px 4px; border: 0; border-radius: 7px; background: transparent; color: inherit; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; text-align: right; }
.cl-week .cw-clock select:last-child { text-align: left; }
.cl-week .cw-clock select:hover:enabled { background: var(--tint); }
.cl-week .cw-clock select:disabled { cursor: default; }
.cl-week .cw-clock option { color: CanvasText; background: Canvas; }
.cl-week .cw-slot > small { text-align: right; }
.cl-week .cw-foot { margin-top: 14px; }
.cl-week .cw-error { margin: 10px 0 0; color: #e46648; }
.cl-week .cw-copy { margin-top: 12px; padding: 12px; background: var(--tint); border-radius: 10px; }
.cl-week .cw-copy label { display: inline-flex; align-items: center; gap: 4px; margin: 10px 12px 10px 0; cursor: pointer; }
@container (max-width: 450px) {
  .cl-week .cw-slot { grid-template-columns: 1fr auto; gap: 8px; }
  .cl-week .cw-times { grid-area: 2 / 1 / 3 / -1; }
  .cl-week .cw-days { gap: 3px; }
  .cl-week .cw-days button { font-size: 12px; }
  .cl-week .cw-days span { font-size: 10px; }
}
`

function duration(day) {
  const total = day.reduce((n, slot) => slot.enabled ? n + minutes(slot.end) - minutes(slot.start) : n, 0)
  if (!total) return '休息'
  if (total < 60) return total + '分'
  return Math.floor(total / 60) + 'h' + (total % 60 ? String(total % 60).padStart(2, '0') : '')
}

export function makeScheduleEditor(React) {
  const h = React.createElement
  // 原生 time 控件会跟随系统区域显示 AM/PM。分开选择时、分，存储仍为 HH:MM。
  const options = count => Array.from({ length: count }, (_, i) => {
    const digits = String(i).padStart(2, '0')
    return h('option', { key: digits, value: digits }, digits)
  })
  const hours = options(24)
  const mins = options(60)
  function clock(label, value, onChange, disabled = false) {
    const [hour, minute] = value.split(':')
    return h('div', { className: 'cw-clock', role: 'group', 'aria-label': label, 'aria-disabled': disabled },
      h('select', {
        'aria-label': label + '小时', value: hour, disabled,
        onChange: e => onChange(e.target.value + ':' + minute),
      }, hours),
      h('span', { 'aria-hidden': true }, ':'),
      h('select', {
        'aria-label': label + '分钟', value: minute, disabled,
        onChange: e => onChange(hour + ':' + e.target.value),
      }, mins),
    )
  }

  return function ScheduleEditor({ settings, patch }) {
    const value = settings.workSchedule || initialSchedule(settings.offwork)
    const onChange = workSchedule => patch({ workSchedule })
    const [index, setIndex] = React.useState(() => weekday(new Date()))
    const [draft, setDraft] = React.useState(null)
    const [targets, setTargets] = React.useState(null)
    const day = draft || value.days[index]
    const error = dayError(day)

    function select(i) {
      if (i === index) return
      setIndex(i)
      setDraft(null)
      setTargets(null)
    }

    function edit(i, patch) {
      const next = day.map((slot, j) => i === j ? { ...slot, ...patch } : slot)
      // 编辑中的半个时间或冲突只留在本页，避免气泡和宿主使用无效排班。
      if (dayError(next)) return setDraft(next)
      setDraft(null)
      onChange({ ...value, days: value.days.map((old, j) => j === index ? next : old) })
    }

    function copy() {
      const days = value.days.map((old, j) => targets.includes(j) ? day.map(s => ({ ...s })) : old)
      onChange({ ...value, days })
      setTargets(null)
    }

    return h('section', { className: 'cl-week', 'aria-label': '每周作息' },
      h('style', null, styles),
      h('div', { className: 'cw-line' },
        h('h3', null, '下班时间'),
        h('div', { className: 'cw-mode', role: 'group', 'aria-label': '日程模式' },
          ['每天相同', '按星期设置'].map((name, i) => h('button', {
            type: 'button', key: name, 'aria-pressed': value.enabled === !!i,
            onClick: () => {
              if (value.enabled === !!i) return
              setDraft(null)
              setTargets(null)
              onChange({ ...value, enabled: !!i })
            },
          }, name)),
        ),
      ),
      !value.enabled ? h('div', { className: 'cw-line cw-single' },
        h('small', null, '每天的下班时间'),
        clock('每天的下班时间', settings.offwork || OFFWORK_DEFAULT, offwork => patch({ offwork })),
      ) : h('div', null,
        h('div', { className: 'cw-days', role: 'group', 'aria-label': '选择星期' },
          WEEKDAYS.map((name, i) => h('button', {
            type: 'button', key: name, 'aria-pressed': i === index, onClick: () => select(i),
          }, name, h('span', { title: '当天总工时' }, duration(value.days[i])))),
        ),
        day.map((slot, i) => {
          const label = PERIODS[i]
          const time = (key, title) => clock(label + title, slot[key], v => edit(i, { [key]: v }), !slot.enabled)
          return h('div', { className: 'cw-slot', key: index + label },
            h('label', null, h('input', {
              type: 'checkbox', checked: slot.enabled,
              onChange: e => edit(i, e.target.checked ? { enabled: true } : { ...value.days[index][i], enabled: false }),
            }), label),
            h('div', { className: 'cw-times' }, time('start', '开始'), h('small', null, '至'), time('end', '结束')),
            h('small', null, !slot.enabled ? '未启用' : endLabel(day, i)),
          )
        }),
        error && h('p', { role: 'alert', className: 'cw-error' }, error + '。本次修改未保存。'),
        h('div', { className: 'cw-line cw-foot' },
          h('small', null, WEEKDAYS[index] + ' · ' + (day.some(s => s.enabled) ? '取消全部勾选即为休息日' : '全天休息')),
          h('button', {
            type: 'button', disabled: !!error, 'aria-expanded': !!targets,
            onClick: () => setTargets(targets ? null : []),
          }, targets ? '取消复制' : '复制到其他天'),
        ),
        targets && h('div', { className: 'cw-copy' },
          h('strong', null, '用' + WEEKDAYS[index] + '的安排覆盖所选日期'),
          h('div', null, WEEKDAYS.map((name, i) => i !== index && h('label', { key: name },
            h('input', {
              type: 'checkbox', checked: targets.includes(i),
              onChange: e => setTargets(e.target.checked ? [...targets, i] : targets.filter(j => j !== i)),
            }), name,
          ))),
          h('div', { className: 'cw-line' },
            h('button', { type: 'button', onClick: () => setTargets([0, 1, 2, 3, 4].filter(i => i !== index)) }, '选中工作日'),
            h('button', { type: 'button', className: 'cw-primary', disabled: !!error || !targets.length, onClick: copy }, '确认复制'),
          ),
        ),
      ),
    )
  }
}
