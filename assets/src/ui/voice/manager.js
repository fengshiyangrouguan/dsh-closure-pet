import { guardVoiceDrag } from './drag.js'
import { controls, langName, request } from './api.js'
import { makeEditor } from './editor.js'
import { makeReferences } from './references.js'
import { makeInstaller, installing } from './installer.js'

const labels = {
  queued: '排队中',
  running: '正在生成',
  cancelled: '已取消',
  timeout: '生成超时',
  candidate: '候选音频',
  saved: '已绑定',
  failed: '生成失败',
}
const active = (j) => ['queued', 'running'].includes(j.state)
const tabs = { make: '生成语音', refs: '参考素材', clips: '语音库', engine: '引擎设置' }
const sessionKey = 'dsh-closure-voice-jobs'
const style = `
.cv-studio{box-sizing:border-box;width:min(660px,94vw);max-height:88vh;padding:18px;color:#e3edf1;background:#182332;border:2px solid #819bb1;box-shadow:5px 5px 0 #101822;font:14px/1.65 'Ark Pixel',monospace;overflow:auto;overflow-wrap:anywhere;color-scheme:dark}
.cv-studio::backdrop{background:#091321ab}.cv-studio .cv-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.cv-studio strong{font-size:16px;color:#99ead6}.cv-studio small,.cv-studio p{color:#b1c4d3;margin:6px 0}.cv-studio .cv-warn{color:#ffd28a}
.cv-studio button,.cv-studio select,.cv-studio textarea,.cv-studio input:not([type=checkbox]){font:inherit;max-width:100%;box-sizing:border-box;padding:5px 9px;background:#233447;color:inherit;border:1px solid #567085;border-radius:0;min-width:0}
.cv-studio button{box-shadow:0 2px #0b1421;cursor:pointer}.cv-studio button:hover:not(:disabled),.cv-studio button.primary{color:#102d32;background:#81dfc8;border-color:#abf5e3}
.cv-studio button:disabled{opacity:.5;cursor:default}.cv-studio article{border-top:1px dashed #556d82;padding:12px 0 2px;margin-top:10px}
.cv-studio textarea,.cv-studio progress{width:100%;accent-color:#81dfc8}.cv-studio audio{max-width:100%;height:34px}.cv-studio input[type=range]{flex:1;accent-color:#ffc670}
.cv-studio .cv-tabs{background:#182332;box-shadow:none;margin-bottom:16px;border-bottom:2px solid #43586d;padding-bottom:10px}.cv-studio h4{margin:16px 0 4px}`

export function makeManager(React) {
  const { createElement: h, useState, useRef, useEffect } = React
  const { button, row, language, player } = controls(React)
  const Editor = makeEditor(React),
    References = makeReferences(React),
    Installer = makeInstaller(React)
  return function Manager({ initial, close, api }) {
    const dialog = useRef(null)
    const dropZone = useRef(null)
    const [tab, setTab] = useState(initial ? 'make' : 'engine')
    const [engine, setEngine] = useState({}),
      [refs, setRefs] = useState([]),
      [clips, setClips] = useState({})
    const [line, setLine] = useState(initial),
      [lang, setLang] = useState('zh'),
      [ja, setJa] = useState('')
    const [verifiedId, setVerifiedId] = useState(null)
    const [refId, setRefId] = useState(''),
      [jobs, setJobs] = useState([]),
      [edit, setEdit] = useState(null)
    const [busy, setBusy] = useState(false),
      [message, setMessage] = useState('')
    const error = (e) => setMessage(e.message || '请求失败，请重试。')
    const loadEngine = async () => setEngine(await request('engine'))
    const loadRefs = async () => setRefs(await request('references'))
    const loadClips = async () => setClips(await request('manifest.json'))
    async function run(fn) {
      if (busy) return
      setBusy(true)
      setMessage('')
      try {
        await fn()
      } catch (e) {
        error(e)
      } finally {
        setBusy(false)
      }
    }
    async function saved() {
      await Promise.all([api.refreshVoice(), loadClips()])
      setMessage('已更新，下一次播放立即生效。')
    }
    function update(job) {
      setJobs((old) => [job, ...old.filter((j) => j.id !== job.id)].slice(0, 16))
    }
    useEffect(() => {
      if (initial && initial === line && clips[initial]?.textJa)
        setJa((previous) => previous || clips[initial].textJa)
    }, [initial, clips])
    useEffect(() => {
      const node = dialog.current
      node.showModal()
      const releaseDrag = guardVoiceDrag(node, dropZone)
      let live = true
      Promise.all([loadEngine(), loadRefs(), loadClips()]).catch(error)
      try {
        const ids = JSON.parse(sessionStorage.getItem(sessionKey) || '[]')
        for (const id of ids.slice(0, 16))
          request('jobs/' + id)
            .then((job) => {
              if (live) update(job)
            })
            .catch(() => {})
      } catch {
        /* session storage may be unavailable */
      }
      return () => {
        live = false
        releaseDrag()
        node.close()
      }
    }, [])
    useEffect(() => {
      try {
        if (jobs.length)
          sessionStorage.setItem(
            sessionKey,
            JSON.stringify(jobs.filter((j) => active(j) || j.state === 'candidate').map((j) => j.id)),
          )
      } catch {}
      if (!jobs.some(active) && !installing(engine.state)) return
      let live = true
      const timer = setInterval(async () => {
        try {
          if (installing(engine.state)) {
            const next = await request('engine')
            if (live) setEngine(next)
          }
          const results = await Promise.all(
            jobs.filter(active).map(async (j) => {
              try {
                return await request('jobs/' + j.id)
              } catch (e) {
                if (e.status === 404) return { ...j, state: 'failed', error: e.message }
                throw e
              }
            }),
          )
          if (live && results.length)
            setJobs((old) => old.map((j) => (active(j) ? results.find((r) => r.id === j.id) || j : j)))
        } catch (e) {
          if (live) error(e)
        }
      }, 1000)
      return () => {
        live = false
        clearInterval(timer)
      }
    }, [jobs, engine.state])
    const choices = refs.filter((r) => r.lang === lang)
    const selected = choices.find((r) => r.id === refId) || choices[0]
    const go = (name) => {
      setTab(name)
      setMessage('')
      dialog.current.scrollTop = 0
    }
    function configure(text, code, translation = '') {
      setLine(text)
      setLang(code)
      setJa(translation)
      go('make')
    }
    function submit(textZh, code, textJa, referenceId, useTranscript) {
      return run(async () => {
        dialog.current.scrollTop = 0
        if (engine.state !== 'ready') throw Error('引擎未就绪，请先查看引擎设置。')
        if (!refs.some((r) => r.id === referenceId && r.lang === code)) {
          configure(textZh, code, textJa)
          throw Error('原参考素材不可用，请重新选择素材后生成。')
        }
        if (code === 'ja' && !textJa) throw Error('请先填写日文译文。')
        setMessage('正在提交生成任务…')
        const job = await request('jobs', 'POST', {
          textZh, textJa, lang: code, referenceId, useTranscript, mock: engine.mock,
        })
        update(job)
        setMessage('已提交新任务：' + langName(code) + ' · ' + textZh)
      })
    }
    function submitCurrent() {
      return submit(line, lang, ja.trim(), selected?.id, verifiedId === selected?.id)
    }
    function retryButton(job) {
      const current = job.textZh === line && job.lang === lang
      const pending = jobs.some((other) => active(other) && other.textZh === job.textZh && other.lang === job.lang)
      return button(pending ? '生成中…' : '重新生成', () => current
        ? submitCurrent()
        : submit(job.textZh, job.lang, job.textJa || '', job.referenceId, job.useTranscript === true),
      busy || pending)
    }
    function make() {
      return h(
        'section',
        null,
        h('strong', null, line || '请在对话池的台词旁点击「生成 AI 语音」'),
        h('p', null, '同一中文原文共享绑定。更改台词不会自动删除旧语音。'),
        row(
          language(lang, setLang),
          h(
            'select',
            { value: selected?.id || '', 'aria-label': '参考素材', onChange: (e) => setRefId(e.target.value) },
            !selected && h('option', { value: '' }, '暂无同语言参考素材'),
            ...choices.map((r) => h('option', { key: r.id, value: r.id }, r.transcript.slice(0, 36))),
          ),
          button('导入素材', () => go('refs')),
        ),
        selected && !engine.mock && h('label', null,
          h('input', { type: 'checkbox', checked: verifiedId === selected.id,
            onChange: (e) => setVerifiedId(e.target.checked ? selected.id : null) }),
          ' 使用逐字稿（Zero-shot）：音字语言一致且逐字校对后勾选，语气更像角色；若是译文/跨语种请保持不勾选。',
        ),
        h('textarea', {
          placeholder: '日文译文（生成日语时必填）',
          value: ja,
          maxLength: 2000,
          onChange: (e) => setJa(e.target.value),
        }),
        row(
          button(
            engine.mock ? '生成模拟测试音' : '生成 AI 语音',
            submitCurrent,
            busy || !line || !selected || engine.state !== 'ready' || (lang === 'ja' && !ja.trim()),
            'primary',
          ),
          engine.state !== 'ready'
            ? button('查看引擎状态', () => go('engine'))
            : h('small', null, engine.mock ? '模拟模式不生成角色人声' : '按需加载，可能需要 1–2 分钟'),
        ),
        ...jobs.map((j) =>
          h(
            'article',
            { key: j.id },
            row(h('strong', null, labels[j.state]), langName(j.lang) + ' · ' + j.textZh),
            j.textJa && h('p', null, j.textJa),
            j.error,
            active(j) && h('progress', { max: 100, value: j.progress }),
            row(
              j.state === 'candidate' && player(`jobs/${j.id}/audio`),
              j.state === 'candidate' && retryButton(j),
              j.state === 'candidate' &&
                button(
                  '确认保存并绑定',
                  () =>
                    run(async () => {
                      update(await request('clips', 'PUT', { jobId: j.id }))
                      await saved()
                    }),
                  busy,
                  'primary',
                ),
              active(j) || j.state === 'candidate'
                ? button(
                    active(j) ? '取消任务' : '放弃候选',
                    () => run(async () => update(await request('jobs/' + j.id, 'DELETE'))),
                    busy,
                  )
                : retryButton(j),
            ),
          ),
        ),
      )
    }
    function library() {
      return h(
        'section',
        null,
        row(
          h('strong', null, '已绑定的自定义语音'),
          button('刷新', () => run(loadClips)),
        ),
        !Object.keys(clips).length && '暂无语音。请从台词旁发起生成，试听后确认绑定。',
        ...Object.entries(clips).flatMap(([textZh, entry]) =>
          ['zh', 'ja']
            .filter((code) => entry[code])
            .map((code) => {
              const clip = { textZh, lang: code, previous: entry[code] }
              function change(restore) {
                if (!confirm(restore ? '恢复第一次保存的原声？' : '删除该语言的语音及其原声备份？')) return
                run(async () => {
                  await request(restore ? 'clips/rollback' : 'clips', restore ? 'POST' : 'DELETE', clip)
                  await saved()
                })
              }
              return h(
                'article',
                { key: clip.previous },
                langName(code) + ' · ' + textZh,
                row(
                  player('audio/' + clip.previous),
                  button('重新生成…', () => configure(textZh, code, entry.textJa), busy),
                  button('编辑剪切', () => {
                    setMessage('')
                    setEdit(clip)
                  }),
                  button('恢复原声', () => change(true), busy),
                  button('删除', () => change(false), busy),
                ),
              )
            }),
        ),
      )
    }
    const shared = { run, busy }
    return h(
      'dialog',
      {
        ref: dialog,
        className: 'cv-studio',
        'aria-label': '语音工作台',
        onCancel: (e) => {
          e.preventDefault()
          if (!busy) close()
        },
      },
      h('style', null, style),
      row(h('strong', { style: { flex: 1 } }, '▤  语音工作台'), button('关闭 ×', close, busy)),
      !edit &&
        h(
          'div',
          { className: 'cv-row cv-tabs', role: 'group', 'aria-label': '语音工作台导航' },
          ...Object.entries(tabs).map(([key, label]) =>
            h(
              'button',
              {
                key,
                type: 'button',
                className: tab === key ? 'primary' : '',
                disabled: busy,
                onClick: () => go(key),
              },
              label,
            ),
          ),
        ),
      message && h('p', { role: 'status', className: 'cv-warn' }, message),
      edit
        ? h(Editor, { ...shared, clip: edit, saved, close: () => setEdit(null) })
        : tab === 'make'
          ? make()
          : tab === 'clips'
            ? library()
            : tab === 'refs'
              ? h(References, {
                  ...shared,
                  refs,
                  dropZone,
                  reload: loadRefs,
                  choose: (r) => {
                    setLang(r.lang)
                    setRefId(r.id)
                    go('make')
                  },
                })
              : h(Installer, { ...shared, engine, setEngine, reload: loadEngine }),
    )
  }
}
