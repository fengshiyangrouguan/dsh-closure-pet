import { controls, request, upload, langName } from './api.js'
import { mono } from './waveform.js'

export function makeReferences(React) {
  const { createElement: h, useState, useRef } = React
  const { button, row, player, language } = controls(React)
  return function References({ refs, reload, run, busy, choose }) {
    const [lang, setLang] = useState('zh'),
      [transcript, setTranscript] = useState(''),
      [allow, setAllow] = useState(false)
    const [file, setFile] = useState(null)
    const [items, setItems] = useState([])
    const [selected, setSelected] = useState('')
    const [notice, setNotice] = useState('')
    const [dragging, setDragging] = useState(false)
    const input = useRef(null)
    const entry = items.find((item) => String(item.id) === selected)
    async function loadWiki() {
      setNotice('正在读取语音记录…')
      try {
        const data = await request('prts')
        setItems(data.items)
        setNotice('已读取 ' + data.items.length + ' 条语音记录。只预填文字，请自行选择有权使用的本地音频。')
      } catch (e) {
        setNotice(
          (e.message === 'PRTS_TIMEOUT' ? '读取 PRTS 超时。' : '暂时无法读取 PRTS 条目。') +
            '仍可手动填写逐字稿并导入本地音频。',
        )
      }
    }
    function select(id, code) {
      const next = items.find((item) => String(item.id) === id)
      if (
        next &&
        transcript.trim() &&
        transcript !== (entry?.transcripts[lang] || '') &&
        !confirm('切换将替换当前逐字稿，继续？')
      )
        return
      setLang(code)
      setSelected(id)
      if (next || entry) setTranscript(next?.transcripts[code] || '')
      setAllow(false)
    }
    function pick(files) {
      setDragging(false)
      if (busy) return
      setAllow(false)
      setFile(null)
      if (files.length !== 1 || files[0].size > 16 * 1024 * 1024) {
        setNotice('请一次选择一个不超过 16 MiB 的本地音频文件。')
        return
      }
      setFile(files[0])
      setNotice('')
    }
    async function add() {
      if (!file || file.size > 16 * 1024 * 1024) throw Error('请选择不超过 16 MiB 的本地音频。')
      const ctx = new AudioContext({ sampleRate: 16000 })
      try {
        const audio = await ctx.decodeAudioData(await file.arrayBuffer())
        if (audio.duration < 0.1 || audio.duration > 30) throw Error('参考音频需在 0.1–30 秒之间。')
        const ref = await request(
          'references',
          'POST',
          upload({ lang, transcript: transcript.trim(), consent: 'true' }, mono(audio), audio.sampleRate),
        )
        await reload()
        choose(ref)
      } finally {
        await ctx.close()
      }
    }
    return h(
      'section',
      null,
      h('strong', null, '导入本地参考音频'),
      h('p', null, '建议 3–10 秒干净人声。支持浏览器可解码的音频，自动转为 16 kHz 单声道 WAV。'),
      row(
        button('从 PRTS 导入', () => run(loadWiki), busy),
        h(
          'a',
          {
            href: 'https://prts.wiki/w/可露希尔/语音记录',
            target: '_blank',
            rel: 'noopener noreferrer',
            style: { color: '#99ead6', textDecoration: 'underline' },
          },
          '打开 PRTS 官方页面 ↗',
        ),
      ),
      notice && h('p', { role: 'status' }, notice),
      row(
        language(lang, (code) => select(selected, code)),
        items.length > 0 &&
          h(
            'select',
            {
              'aria-label': 'PRTS 语音条目',
              value: selected,
              disabled: busy,
              onChange: (e) => select(e.target.value, lang),
            },
            h('option', { value: '' }, '选择语音条目（' + items.length + '）'),
            ...items.map((item) =>
              h('option', { key: item.id, value: String(item.id) }, item.id + ' · ' + item.title),
            ),
          ),
      ),
      entry && h('small', null, entry.filename + ' · 请试听并校对逐字稿'),
      entry &&
        lang === 'ja' &&
        !entry.transcripts.ja &&
        h('p', { className: 'cv-warn' }, 'Wiki 暂无日文逐字稿，请手动填写并校对。'),
      h(
        'div',
        {
          onDragOver: (e) => {
            e.preventDefault()
            e.stopPropagation()
            setDragging(true)
          },
          onDragLeave: () => setDragging(false),
          onDrop: (e) => {
            e.preventDefault()
            e.stopPropagation()
            pick(e.dataTransfer.files)
          },
          style: {
            border: '2px dashed ' + (dragging ? '#81dfc8' : '#567085'),
            padding: 12,
            margin: '12px 0',
            background: dragging ? '#284c59' : 'transparent',
          },
        },
        h('input', {
          ref: input,
          hidden: true,
          type: 'file',
          accept: 'audio/*',
          'aria-label': '本地参考音频',
          onChange: (e) => {
            if (e.target.files.length) pick(e.target.files)
            e.target.value = ''
          },
        }),
        row(
          button('选择本地音频', () => input.current.click(), busy),
          file ? file.name : '或将一个音频文件拖到这里',
        ),
      ),

      h('textarea', {
        value: transcript,
        maxLength: 2000,
        onChange: (e) => setTranscript(e.target.value),
        placeholder: '逐字填写参考音频中实际说出的内容',
      }),
      h(
        'label',
        null,
        h('input', { type: 'checkbox', checked: allow, onChange: (e) => setAllow(e.target.checked) }),
        ' 我有权使用此音频进行语音生成',
      ),
      row(button('导入并选用', () => run(add), busy || !file || !allow || !transcript.trim(), 'primary')),
      h('h4', null, '已导入 · ' + refs.length),
      ...refs.map((ref) =>
        h(
          'article',
          { key: ref.id },
          langName(ref.lang) + ' · ' + ref.transcript,
          row(
            player(`references/${ref.id}/audio`),
            button('选用', () => choose(ref)),
            button(
              '删除',
              () =>
                run(async () => {
                  if (!confirm('删除参考素材？已保存的语音不会受影响。')) return
                  await request('references', 'DELETE', { id: ref.id })
                  await reload()
                }),
              busy,
            ),
          ),
        ),
      ),
    )
  }
}
