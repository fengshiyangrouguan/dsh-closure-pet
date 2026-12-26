import { controls, request, upload, langName } from './api.js'
import { mono } from './waveform.js'

export function makeReferences(React) {
  const { createElement: h, useState, useRef } = React
  const { button, row, player, language } = controls(React)
  return function References({ refs, reload, run, busy, choose }) {
    const [lang, setLang] = useState('zh'),
      [transcript, setTranscript] = useState(''),
      [allow, setAllow] = useState(false)
    const input = useRef(null)
    async function add() {
      const file = input.current.files[0]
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
        language(lang, setLang),
        h('input', { ref: input, type: 'file', accept: 'audio/*', 'aria-label': '本地参考音频' }),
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
      row(
        button('导入并选用', () => run(add), busy || !allow || !transcript.trim(), 'primary'),
        button('PRTS 自动导入', () => run(() => request('references', 'POST', { source: 'prts' })), busy),
      ),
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
