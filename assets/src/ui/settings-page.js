// DSH 设置页：可露希尔桌宠低频配置。
// React 由 client-entry 注入，避免依赖额外运行时。

import DEFAULT_DIALOGUES from '../config/dialogues.json' with { type: 'json' }
import { PREFIX } from '../core/env.js'
import { SETTINGS_DEFAULTS } from '../shared/protocol.js'
import { makeScheduleEditor } from './schedule-editor.js'

import { makeManager } from './voice/manager.js'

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
  ['turnEnd', '本轮结束'],
]

const INTERACT_GROUPS = [
  ['interact', '通用池'],
  ['interactIdle', '闲时交互'],
  ['interactSadIdle', '悲伤时交互'],
  ['interactThinkIdle', '思考时交互'],
]

export function makeSettingsSection(React) {
  const h = React.createElement
  const Manager = makeManager(React)
  const ScheduleEditor = makeScheduleEditor(React)

  function Field(props) {
    return h('label', { style: { display: 'flex', alignItems: 'center', gap: 12, margin: '10px 0' } },
      h('span', { style: { width: 150, color: 'var(--dsh-text-2, #666)' } }, props.label),
      h('input', {
        type: 'number', value: props.value, min: props.min, step: props.step || 1,
        onChange: (e) => props.onChange(Number(e.target.value)),
        style: { width: 140, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--dsh-border, #ccc)', background: 'transparent', color: 'inherit' },
      }),
      props.hint ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, props.hint) : null,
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

  function DesktopWindowField() {
    var hook = React.useState({ running: false, busy: false, loading: true, error: '', electron: null })
    var st = hook[0]
    var setSt = hook[1]
    function patch2(next) { setSt(Object.assign({}, st, next)) }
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
        refresh()
        var t = setInterval(refresh, 4000)
        return function () { clearInterval(t) }
      }, [])
    }
    function act(which) {
      patch2({ busy: true, error: '' })
      fetch(PREFIX + '/desktop/' + which, { method: 'POST' })
        .then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { return { ok: r.ok, j: j } }) })
        .then(function (res) {
          var j = res.j || {}
          if (!res.ok || j.ok === false) { patch2({ busy: false, error: j.error || '操作失败' }); return }
          refresh()
          setTimeout(function () { patch2({ busy: false }) }, 700)
        })
        .catch(function (e) { patch2({ busy: false, error: String((e && e.message) || e) }) })
    }
    var statusText = st.loading ? '检测中…' : (st.running ? '副窗运行中（系统置顶）' : '副窗未开启')
    return h('div', { style: { margin: '14px 0', padding: '10px 12px', border: '1px solid var(--dsh-border, #ccc)', borderRadius: 8 } },
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
        h('div', null,
          h('strong', { style: { fontSize: 14 } }, '桌面副窗（离开 DSH 也显示）'),
          h('div', { style: { fontSize: 12, opacity: 0.7, marginTop: 2 } }, statusText + (st.electron ? '' : ' · 未找到 Electron 运行时')),
          st.error ? h('div', { style: { fontSize: 12, color: '#c0392b', marginTop: 4 } }, st.error) : null
        ),
        h('span', { style: { display: 'inline-flex', gap: 8 } },
          h('button', { type: 'button', disabled: st.busy || st.running, onClick: function () { act('start') }, style: { padding: '4px 12px', borderRadius: 6, border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', cursor: 'pointer' } }, '开启副窗'),
          h('button', { type: 'button', disabled: st.busy || !st.running, onClick: function () { act('stop') }, style: { padding: '4px 12px', borderRadius: 6, border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', cursor: 'pointer' } }, '关闭')
        )
      ),
      h('div', { style: { fontSize: 12, opacity: 0.6, marginTop: 6 } }, '独立置顶透明窗，可在任意应用上方显示；与上方“启用桌宠”（DSH 网页内）互不影响。')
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
          disabled: list.length >= 40, onClick: () => update(list.concat('')),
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
          maxLength: 200, style: { flex: 1, minWidth: 0, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--dsh-border, #ccc)', background: 'transparent', color: 'inherit' },
        }),
        h('button', {
          type: 'button', disabled: !text.trim(), onClick: () => props.openVoice(text.trim().slice(0,200)),
          style: { cursor:'pointer', background:'transparent', color:'inherit', border:'1px solid var(--dsh-border,#888)', borderRadius:4 },
        }, '生成 AI 语音'),
        h('button', {
          type: 'button', onClick: () => update(list.filter((_, j) => j !== i)),
          style: { border: '1px solid var(--dsh-border, #bbb)', background: 'transparent', color: 'inherit', borderRadius: 6, cursor: 'pointer', padding: '2px 8px' },
        }, '−'),
      )),
    )
  }

  return function SettingsSection({ close }) {
    const [voiceLine, setVoiceLine] = React.useState(null)
    const api = window.__dshClosurePet
    const [settings, setSettings] = React.useState(function () {
      const base = api && api.settings ? api.settings : {}
      return Object.assign({}, SETTINGS_DEFAULTS, base, {
        dialogues: Object.assign({}, DEFAULT_DIALOGUES, base.dialogues || {}),
      })
    })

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

    function patch(next, payload = next) {
      setSettings(Object.assign({}, settings, next))
      if (api && api.setSettings) {
        // 本地立即生效，但不要走旧的整包 saveSettings；由这里直接 PATCH 宿主配置，
        // 只提交改动的字段，避免用客户端默认值覆盖已持久化的 dialogues。
        api.setSettings(next, false)
      }
      fetch(PREFIX + '/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: payload }),
      }).catch(function () {})
    }

    function patchDialogue(key, value) {
      const dialogues = Object.assign({}, settings.dialogues || {})
      dialogues[key] = value
      patch({ dialogues }, { dialogues: { [key]: value } })
    }

    if (!api) {
      return h('div', { style: { padding: 24, opacity: 0.7 } }, '桌宠还在启动，请稍后再打开设置。')
    }

    return h('div', { style: { padding: '8px 4px 32px', maxWidth: 720 } },
      h('h2', { style: { margin: '0 0 4px', fontSize: 20 } }, '可露希尔桌宠'),
      h('p', { style: { margin: '0 0 18px', opacity: 0.65, fontSize: 13 } }, '低频配置。大小、透明度、气泡样式仍在右键面板里。'),

      h('h3', { style: { margin: '0 0 4px', fontSize: 16 } }, '桌宠'),
      h(Toggle, {
        label: '启用桌宠',
        value: settings.enabled !== false,
        onChange: (v) => patch({ enabled: v }),
        hint: '关掉后隐藏 DSH 窗口内的桌宠与气泡，保留设置',
      }),
      h(DesktopWindowField, null),
      h('button', { type:'button', onClick:()=>setVoiceLine(''), style:{ background:'#203646', color:'#99ead6', border:'2px solid #55788a', padding:'7px 12px', cursor:'pointer' } }, '▤  语音工作台'),
      h('p', {style:{fontSize:12,opacity:.72}}, '管理引擎、参考素材与已保存语音。下方每条台词均可单独选配声音。'),
      voiceLine !== null && h(Manager,{initial:voiceLine, api, close:()=>setVoiceLine(null)}),

      h('h3', { style: { margin: '0 0 4px', fontSize: 16 } }, '气泡内容'),
      h(Toggle, {
        label: '显示时间与倒计时',
        value: settings.bubbleClock !== false,
        onChange: (v) => patch({ bubbleClock: v }),
        hint: '日期、星期、当前时间与距下班还有多久；关掉后退回余额账单',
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

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '闲时对话池'),
      STATE_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title, openVoice: setVoiceLine,
          value: (settings.dialogues && settings.dialogues[key]) || [],
          onChange: (v) => patchDialogue(key, v),
        })),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '点击交互对话池'),
      h('p', { style: { margin: '0 0 8px', opacity: 0.62, fontSize: 12 } }, '每次点击从「通用池 + 当前状态池」中抽取；三种状态各有一份独立的闲时对话池。'),
      INTERACT_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title, openVoice: setVoiceLine,
          value: (settings.dialogues && settings.dialogues[key]) || [],
          onChange: (v) => patchDialogue(key, v),
        })),

      h('h3', { style: { margin: '26px 0 4px', fontSize: 16 } }, '特殊事件对话池'),
      EVENT_GROUPS.map(([key, title]) =>
        h(ListEditor, {
          key: key, title: title, openVoice: setVoiceLine,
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
