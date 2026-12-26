// DSH 设置页：可露希尔桌宠低频配置。
// React 由 client-entry 注入，避免依赖额外运行时。

import DEFAULT_DIALOGUES from '../config/dialogues.json' with { type: 'json' }
import { PREFIX } from '../core/env.js'
import {
  SETTINGS_DEFAULTS, BUBBLE_FONT_SIZE_PRESETS, BUBBLE_FONT_SIZE_MIN, BUBBLE_FONT_SIZE_MAX,
  RECHARGE_PIN_PROMPT_DEFAULT, RECHARGE_PIN_PROMPT_MAX, normalizeBubbleFontSize,
  TURN_END_AMOUNT_TOKEN, TURN_END_MESSAGE_DEFAULT, TURN_END_MESSAGE_MAX,
  APPROVAL_PROMPT_DEFAULT, APPROVAL_PROMPT_MAX,
  normalizeDisplayScope,
} from '../shared/protocol.js'
import { makeScheduleEditor } from './schedule-editor.js'

const STATE_GROUPS = [
  ['idle', '闲时随机'],
  ['sadIdle', '悲伤时随机'],
  ['thinkIdle', '思考时随机'],
]

const EVENT_GROUPS = [
  ['credited', '到账'],
  ['peakTime', '峰时'],
  ['valleyTime', '谷时'],
  ['lowBalance', '余额不足'],
  ['turnInterrupted', '对话中断'],
  ['error', '出错'],
  ['toolSuccess', '工具成功'],
]

const INTERACT_GROUPS = [
  ['interact', '通用池'],
  ['interactIdle', '闲时交互'],
  ['interactSadIdle', '悲伤时交互'],
  ['interactThinkIdle', '思考时交互'],
]

export function makeSettingsSection(React) {
  const h = React.createElement
  const ScheduleEditor = makeScheduleEditor(React)

  function Field(props) {
    return h('label', { style: { display: 'flex', alignItems: 'center', gap: 12, margin: '10px 0' } },
      h('span', { style: { width: 150, color: 'var(--dsh-text-2, #666)' } }, props.label),
      h('input', {
        type: 'number', value: props.value, min: props.min, max: props.max, step: props.step || 1,
        onChange: (e) => props.onChange(Number(e.target.value)),
        style: { width: 140, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--dsh-border, #ccc)', background: 'transparent', color: 'inherit' },
      }),
      props.hint ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, props.hint) : null,
    )
  }

  function TextField(props) {
    return h('label', { style: { display: 'flex', alignItems: 'center', gap: 12, margin: '10px 0' } },
      h('span', { style: { width: 150, flex: '0 0 150px', color: 'var(--dsw-alias-label-secondary, var(--dsh-text-2, #666))' } }, props.label),
      h('input', {
        type: 'text', value: props.value, maxLength: props.maxLength, placeholder: props.placeholder || '',
        onChange: (e) => props.onChange(e.target.value),
        style: {
          flex: '1 1 240px', maxWidth: 400, padding: '6px 8px', borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l1, var(--dsh-border, #ccc))',
          background: 'transparent', color: 'inherit',
        },
      }),
      props.hint ? h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' } }, props.hint) : null,
    )
  }

  /** 气泡字号控件：大=现版默认字号（100%，上限），小/中/大三个固定挡位 + 逐 % 滑杆。 */
  function BubbleSizeEditor(props) {
    const value = normalizeBubbleFontSize(props.value, 100)
    const border = '1px solid var(--dsw-alias-border-l1, var(--dsh-border, #ccc))'
    return h('div', {
      role: 'group', 'aria-label': props.label,
      style: { display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0', flexWrap: 'wrap' },
    },
      h('span', { style: { width: 86, flex: '0 0 86px', color: 'var(--dsw-alias-label-secondary, var(--dsh-text-2, #666))' } }, props.label),
      h('span', { style: { display: 'inline-flex', gap: 4, flex: '0 0 auto' } },
        BUBBLE_FONT_SIZE_PRESETS.map((preset) => {
          const on = value === preset.value
          return h('button', {
            key: preset.id,
            type: 'button',
            title: preset.label + '：' + preset.value + '%',
            'aria-label': props.label + '：' + preset.label + '（' + preset.value + '%）',
            'aria-pressed': on,
            onClick: () => props.onChange(preset.value),
            style: {
              minWidth: 34, padding: '3px 8px', borderRadius: 6, cursor: 'pointer',
              border: on ? '1px solid var(--dsw-alias-brand-primary, #4d6bfe)' : border,
              background: on ? 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.15))' : 'transparent',
              color: 'inherit', fontWeight: on ? 700 : 400,
            },
          }, preset.label)
        })
      ),
      h('input', {
        type: 'range', min: BUBBLE_FONT_SIZE_MIN, max: BUBBLE_FONT_SIZE_MAX, step: 1, value: value,
        'aria-label': props.label + '百分比（最大 100%）',
        'aria-valuetext': value + '%',
        onChange: (e) => props.onChange(Number(e.target.value)),
        style: {
          flex: '1 1 160px', minWidth: 140, cursor: 'pointer',
          accentColor: 'var(--dsw-alias-brand-primary, #4d6bfe)',
        },
      }),
      h('span', {
        style: { width: 44, flex: '0 0 44px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
      }, value + '%'),
    )
  }

  function Toggle(props) {
    return h('label', { style: { display: 'flex', alignItems: 'center', gap: 12, margin: '10px 0' } },
      h('span', { style: { width: 150, color: 'var(--dsh-text-2, #666)' } }, props.label),
      h('input', {
        type: 'checkbox', checked: !!props.value,
        onChange: (e) => props.onChange(e.target.checked),
        style: { width: 16, height: 16, cursor: 'pointer' },
      }),
      props.hint ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, props.hint) : null,
    )
  }

  function PresenceStatus(props) {
    var hook = React.useState({ running: false, busy: false, loading: true, error: '', electron: null })
    var st = hook[0]
    var setSt = hook[1]
    function patch2(next) {
      setSt(function (prev) { return Object.assign({}, prev, typeof next === 'function' ? next(prev) : next) })
    }
    var enabled = props.enabled !== false
    var scope = normalizeDisplayScope(props.displayScope)
    var desktopActive = enabled && scope === 'desktop'
    function refresh() {
      if (typeof fetch !== 'function') return
      fetch(PREFIX + '/desktop/health', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null })
        .then(function (j) {
          var d = j && j.desktop
          patch2({ loading: false, running: !!(d && d.running), electron: d && d.electron, error: (d && d.lastError) || '' })
        })
        .catch(function () { patch2({ loading: false }) })
    }
    if (React.useEffect) {
      React.useEffect(function () {
        var alive = true
        if (!desktopActive) {
          patch2({ loading: false, running: false, busy: false, error: '', electron: null })
          return function () { alive = false }
        }
        function poll() {
          if (typeof fetch !== 'function') return
          fetch(PREFIX + '/desktop/health', { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null })
            .then(function (j) {
              if (!alive) return
              var d = j && j.desktop
              patch2({ loading: false, running: !!(d && d.running), electron: d && d.electron, error: (d && d.lastError) || '' })
            })
            .catch(function () { if (alive) patch2({ loading: false }) })
        }
        patch2({ loading: true, error: '' })
        poll()
        var t = setInterval(poll, 2500)
        return function () { alive = false; clearInterval(t) }
      }, [desktopActive])
    }
    function retry() {
      patch2({ busy: true, error: '' })
      fetch(PREFIX + '/desktop/start', { method: 'POST' })
        .then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { return { ok: r.ok, j: j } }) })
        .then(function (res) {
          var j = res.j || {}
          if (!res.ok || j.ok === false) { patch2({ busy: false, loading: false, error: j.error || '桌面桌宠未能启动' }); return }
          refresh()
          setTimeout(function () { patch2({ busy: false }) }, 300)
        })
        .catch(function (e) { patch2({ busy: false, error: String((e && e.message) || e) }) })
    }
    var statusText
    if (!enabled) statusText = '桌宠已关闭'
    else if (scope === 'window') statusText = '仅在 DSH 窗口内显示'
    else if (st.error) statusText = '桌面桌宠未能启动'
    else if (st.loading) statusText = '正在切换…'
    else if (st.running) statusText = '仅在桌面全局显示'
    else statusText = '桌面桌宠尚未启动'
    return h('div', {
      role: 'status', 'aria-live': 'polite',
      style: { margin: '12px 0', padding: '10px 12px', border: '1px solid var(--dsh-border, #ccc)', borderRadius: 8 },
    },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
        h('div', { style: { flex: '1 1 280px' } },
          h('strong', { style: { fontSize: 14 } }, '显示状态'),
          h('div', { style: { fontSize: 12, opacity: 0.75, marginTop: 2 } }, statusText),
          desktopActive && !st.electron && !st.running && !st.loading && !st.busy ? h('div', { style: { fontSize: 12, opacity: 0.65, marginTop: 2 } }, '首次启用需准备运行环境，请稍候。') : null,
          st.error ? h('div', { style: { fontSize: 12, color: '#c0392b', marginTop: 4 } }, st.error) : null
        ),
        desktopActive && !st.loading && !st.running && !st.busy ? h('button', {
          type: 'button', onClick: retry,
          style: { padding: '4px 12px', borderRadius: 6, border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', cursor: 'pointer' },
        }, '重试桌面显示') : null
      )
    )
  }

  /** 二选一：桌宠只能出现在其中一处，切换时由宿主调整显示。 */
  function DisplayScopeEditor(props) {
    const value = normalizeDisplayScope(props.value)
    const options = [
      { value: 'window', label: 'DSH 窗口内', hint: '仅显示在 DSH 窗口内' },
      { value: 'desktop', label: '桌面全局', hint: '仅显示在桌面并保持置顶' },
    ]
    return h('fieldset', {
      'aria-label': '桌宠显示范围',
      style: { margin: '8px 0 4px', padding: '8px 12px 10px', border: '1px solid var(--dsw-alias-border-l1, var(--dsh-border, #ccc))', borderRadius: 8 },
    },
      h('legend', { style: { padding: '0 4px', fontSize: 13, color: 'var(--dsw-alias-label-secondary, var(--dsh-text-2, #666))' } }, '显示范围（二选一）'),
      h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap' } },
        options.map((opt) => {
          const on = value === opt.value
          return h('label', {
            key: opt.value,
            style: {
              flex: '1 1 220px', display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px',
              border: on ? '1px solid var(--dsw-alias-brand-primary, #4d6bfe)' : '1px solid transparent',
              borderRadius: 6, cursor: 'pointer', background: on ? 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.12))' : 'transparent',
            },
          },
            h('input', {
              type: 'radio', name: 'dsh-closure-pet-display-scope', value: opt.value, checked: on,
              onChange: () => props.onChange(opt.value),
              style: { marginTop: 2, accentColor: 'var(--dsw-alias-brand-primary, #4d6bfe)', cursor: 'pointer' },
            }),
            h('span', null,
              h('strong', { style: { display: 'block', fontSize: 13, fontWeight: on ? 700 : 500 } }, opt.label),
              h('span', { style: { display: 'block', fontSize: 12, opacity: 0.68, marginTop: 2 } }, opt.hint),
            )
          )
        })
      )
    )
  }

  function ListEditor(props) {
    const list = Array.isArray(props.value) ? props.value : []
    const update = (next) => props.onChange(next)
    return h('div', { style: { margin: '14px 0 18px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
        h('strong', null, props.title),
        h('button', {
          type: 'button',
          onClick: () => update(list.concat('')),
          style: { border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', borderRadius: 6, cursor: 'pointer', padding: '2px 8px' },
        }, '+'),
      ),
      list.length === 0 ? h('div', { style: { fontSize: 12, opacity: 0.6 } }, '空，不显示通知') : null,
      list.map((text, i) => h('div', { key: i, style: { display: 'flex', gap: 6, marginBottom: 4 } },
        h('input', {
          value: text, placeholder: '输入一条对话',
          onChange: (e) => {
            const next = list.slice()
            next[i] = e.target.value
            update(next)
          },
          style: { flex: 1, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--dsh-border, #ccc)', background: 'transparent', color: 'inherit' },
        }),
        h('button', {
          type: 'button', onClick: () => update(list.filter((_, j) => j !== i)),
          style: { border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', borderRadius: 6, cursor: 'pointer', padding: '2px 8px' },
        }, '−'),
      )),
    )
  }

  return function SettingsSection({ close }) {
    const api = window.__dshClosurePet
    const [settings, setSettings] = React.useState(function () {
      const base = api && api.settings ? api.settings : {}
      return Object.assign({}, SETTINGS_DEFAULTS, base, {
        dialogues: Object.assign({}, DEFAULT_DIALOGUES, base.dialogues || {}),
      })
    })
    const [previewHint, setPreviewHint] = React.useState('')
    // 显示范围切换必须串行：先从桌面退出并得到宿主确认，才能在窗口内亮起。
    const [displayRuntime] = React.useState(function () { return { desired: null, queue: Promise.resolve(), seq: 0 } })

    // 打开设置页时从宿主配置与运行时 JSON 重新读取，避免页面早于 boot 完成时用默认值覆盖。
    if (React.useEffect) {
      React.useEffect(function () {
        let alive = true
        Promise.all([
          fetch(PREFIX + '/config', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null),
          fetch(PREFIX + '/assets/src/config/dialogues.json', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null),
        ]).then(([cfg, file]) => {
          if (!alive) return
          const host = (cfg && cfg.settings) || {}
          const dialogues = Object.assign({}, DEFAULT_DIALOGUES, file || {}, host.dialogues || {})
          setSettings(Object.assign({}, SETTINGS_DEFAULTS, host, {
            dialogues,
          }))
        })
        return function () { alive = false }
      }, [])
    }

    function putSettings(next) {
      try {
        return fetch(PREFIX + '/config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: next }),
        }).then(function (r) {
          return r.json().catch(function () { return {} }).then(function (j) {
            return {
              ok: !!r.ok && j.ok !== false && !(j.presence && j.presence.ok === false),
              json: j || {},
            }
          })
        }).catch(function () { return { ok: false, json: {} } })
      } catch (err) {
        return Promise.resolve({ ok: false, json: {} })
      }
    }

    function readDisplay(value) {
      return { enabled: value.enabled !== false, displayScope: normalizeDisplayScope(value.displayScope) }
    }

    function queueDisplay(next) {
      const rt = displayRuntime
      if (!rt.desired) rt.desired = readDisplay(api && api.settings ? api.settings : settings)
      Object.assign(rt.desired, next)
      rt.desired = readDisplay(rt.desired)
      const target = Object.assign({}, rt.desired)
      const seq = ++rt.seq
      setSettings(function (prev) { return Object.assign({}, prev, target) })
      rt.queue = rt.queue.then(function () {
        // 已排队但被后续选择取代的旧目标不必再执行；由最新目标负责收敛。
        if (rt.seq !== seq) return
        const targetVisibleInWindow = target.enabled && target.displayScope === 'window'
        if (!targetVisibleInWindow) {
          // 目标为桌面或关闭时先隐藏窗口内桌宠是安全的（只会减少显示，不会造成两处同时出现）。
          if (api && api.setSettings) api.setSettings(target, false)
          return putSettings(target)
        }
        // 目标为窗口内可见时，宿主必须先停掉桌面桌宠并确认成功，之后才允许窗口内显示。
        return putSettings(target).then(function (res) {
          if (rt.seq !== seq) return
          if (res.ok) {
            if (api && api.setSettings) api.setSettings(target, false)
            return
          }
          // 启动/切换失败：回到宿主当前真实显示状态，避免控件与画面不一致。
          const actual = readDisplay(api && api.settings ? api.settings : settings)
          rt.desired = actual
          setSettings(function (prev) { return Object.assign({}, prev, actual) })
        })
      }).catch(function () {})
    }

    function patch(next, preview) {
      if (next && (Object.prototype.hasOwnProperty.call(next, 'enabled') || Object.prototype.hasOwnProperty.call(next, 'displayScope'))) {
        queueDisplay(next)
        return
      }
      setSettings(function (prev) { return Object.assign({}, prev, next) })
      if (api && api.setSettings) {
        // 本地立即生效，但不要走旧的整包 saveSettings；由这里直接 PATCH 宿主配置，
        // 只提交改动的字段，避免用客户端默认值覆盖已持久化的 dialogues。
        api.setSettings(next, false)
      }
      putSettings(next)
      // 调整气泡宽 / 高 / 字号时即时预览；其余设置不主动弹出气泡。
      if (preview && api && typeof api.previewBubble === 'function') {
        try { api.previewBubble() } catch (err) {}
      }
    }

    function patchDialogue(key, value) {
      const dialogues = Object.assign({}, settings.dialogues || {})
      dialogues[key] = value
      patch({ dialogues: dialogues })
    }

    if (!api) {
      return h('div', { style: { padding: 24, opacity: 0.7 } }, '桌宠还在启动，请稍后再打开设置。')
    }

    return h('div', { style: { padding: '8px 4px 32px', maxWidth: 720 } },
      h('h2', { style: { margin: '0 0 4px', fontSize: 20 } }, '可露希尔桌宠'),
      h('p', { style: { margin: '0 0 18px', opacity: 0.65, fontSize: 13 } }, '桌宠、气泡与对话设置；右键点击桌宠可快速调整外观。'),

      h('h3', { style: { margin: '0 0 4px', fontSize: 16 } }, '气泡字号'),
      h('p', { style: { margin: '0 0 6px', fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' } },
        '小 50% / 中 75% / 大 100%（上限），也可拖动滑杆在 50%–100% 间微调；气泡随字号自动缩放。'),
      h(BubbleSizeEditor, {
        label: '气泡字号', value: settings.bubbleFontSize,
        onChange: (v) => patch({ bubbleFontSize: v }, true),
      }),
      h(Toggle, {
        label: '更多层次的字体视觉效果',
        value: settings.bubbleTiers !== false,
        onChange: (v) => patch({ bubbleTiers: v }),
        hint: '关闭后所有文字字号相同',
      }),

      h('h3', { style: { margin: '0 0 4px', fontSize: 16 } }, '桌宠'),
      h(Toggle, {
        label: '启用桌宠',
        value: settings.enabled !== false,
        onChange: (v) => patch({ enabled: v }),
        hint: '关闭后隐藏桌宠；开启后仅在下方所选范围显示',
      }),
      h(DisplayScopeEditor, {
        value: settings.displayScope,
        onChange: (v) => patch({ displayScope: v }),
      }),
      h(PresenceStatus, {
        enabled: settings.enabled !== false,
        displayScope: settings.displayScope,
      }),

      h('h3', { style: { margin: '0 0 4px', fontSize: 16 } }, '气泡内容'),
      h(Toggle, {
        label: '显示时间与倒计时',
        value: settings.bubbleClock !== false,
        onChange: (v) => patch({ bubbleClock: v }),
        hint: '关闭后显示余额账单',
      }),
      h(ScheduleEditor, { settings, patch }),

      h(Field, {
        label: '余额不足阈值', value: settings.lowThreshold === undefined ? SETTINGS_DEFAULTS.lowThreshold : settings.lowThreshold,
        min: 0, step: 1, onChange: (v) => patch({ lowThreshold: v }), hint: '元',
      }),
      h(Field, {
        label: '闲时对话间隔', value: settings.idleChatterMinutes === undefined ? SETTINGS_DEFAULTS.idleChatterMinutes : settings.idleChatterMinutes,
        min: 0, step: 1, onChange: (v) => patch({ idleChatterMinutes: v }), hint: '分钟；0 = 关闭',
      }),
      h(Field, {
        label: '闲时对话触发概率',
        value: Math.round((settings.idleChatterChance === undefined ? SETTINGS_DEFAULTS.idleChatterChance : settings.idleChatterChance) * 100),
        min: 0, step: 5, onChange: (v) => patch({ idleChatterChance: Math.min(1, Math.max(0, v / 100)) }), hint: '%',
      }),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '每轮工作任务结束提示'),
      h('p', { style: { margin: '0 0 6px', fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' } },
        '每轮任务正常完成后固定显示，点击气泡或 × 收起；&任务消耗金额& 会替换为本轮实际花费，留空则不显示。'),
      h(TextField, {
        label: '本轮结束提示语',
        value: settings.turnEndMessage === undefined ? TURN_END_MESSAGE_DEFAULT : settings.turnEndMessage,
        maxLength: TURN_END_MESSAGE_MAX,
        placeholder: '留空则不显示本轮结束气泡',
        onChange: (v) => patch({ turnEndMessage: String(v).slice(0, TURN_END_MESSAGE_MAX) }),
        hint: '占位符：' + TURN_END_AMOUNT_TOKEN,
      }),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '待审核提醒提示语'),
      h('p', { style: { margin: '0 0 6px', fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' } },
        '收到权限申请时显示，审核结束后自动收起。'),
      h(TextField, {
        label: '审核提示语',
        value: settings.approvalPrompt === undefined ? APPROVAL_PROMPT_DEFAULT : settings.approvalPrompt,
        maxLength: APPROVAL_PROMPT_MAX,
        placeholder: '留空恢复默认提示语',
        onChange: (v) => patch({ approvalPrompt: String(v).slice(0, APPROVAL_PROMPT_MAX) }),
        hint: '留空恢复默认；最多 ' + APPROVAL_PROMPT_MAX + ' 字',
      }),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '点击互动 · 充值余额彩蛋'),
      h('p', { style: { margin: '0 0 6px', fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' } },
        '点击桌宠时按概率固定显示充值余额（不含赠送额度），点击气泡或 × 收起。'),
      h(Field, {
        label: '固定显示余额的概率',
        value: Math.round((settings.rechargePinChance === undefined ? SETTINGS_DEFAULTS.rechargePinChance : settings.rechargePinChance) * 100),
        min: 0, max: 100, step: 1,
        onChange: (v) => patch({ rechargePinChance: Math.min(100, Math.max(0, Number.isFinite(v) ? v : 0)) / 100 }),
        hint: '% · 0 关闭，100 每次触发',
      }),
      h(TextField, {
        label: '余额提示语',
        value: settings.rechargePinPrompt === undefined ? RECHARGE_PIN_PROMPT_DEFAULT : settings.rechargePinPrompt,
        maxLength: RECHARGE_PIN_PROMPT_MAX,
        placeholder: '留空则只显示标题与金额',
        onChange: (v) => patch({ rechargePinPrompt: String(v).slice(0, RECHARGE_PIN_PROMPT_MAX) }),
        hint: '显示在充值金额下方',
      }),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0 0', flexWrap: 'wrap' } },
        h('span', { style: { width: 150, flex: '0 0 150px' } }),
        h('button', {
          type: 'button',
          onClick: function () {
            var shown = api && typeof api.previewRechargePin === 'function' ? !!api.previewRechargePin() : false
            if (typeof setPreviewHint === 'function') {
              setPreviewHint(shown ? '已显示，点击气泡或 × 收起。' : '暂时无法预览：请确认余额已同步、气泡已开启且没有待审核提醒。')
            }
          },
          style: {
            padding: '5px 10px', borderRadius: 6, cursor: 'pointer', color: 'inherit',
            border: '1px solid var(--dsw-alias-border-l1, var(--dsh-border, #bbb))',
            background: 'transparent',
          },
        }, '预览充值余额气泡'),
        previewHint ? h('span', {
          role: 'status',
          style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' },
        }, previewHint) : null,
      ),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '闲时对话池'),
      STATE_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title,
          value: (settings.dialogues && settings.dialogues[key]) || [],
          onChange: (v) => patchDialogue(key, v),
        })),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '点击交互对话池'),
      h('p', { style: { margin: '0 0 8px', opacity: 0.62, fontSize: 12 } }, '每次点击从「通用池 + 当前状态池」中抽取。'),
      INTERACT_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title,
          value: (settings.dialogues && settings.dialogues[key]) || [],
          onChange: (v) => patchDialogue(key, v),
        })),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '特殊事件对话池'),
      EVENT_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title,
          value: (settings.dialogues && settings.dialogues[key]) || [],
          onChange: (v) => patchDialogue(key, v),
        })),

      h('div', { style: { marginTop: 24 } },
        h('button', {
          type: 'button', onClick: close,
          style: { padding: '8px 16px', borderRadius: 8, border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', cursor: 'pointer' },
        }, '关闭'),
      ),
    )
  }
}
