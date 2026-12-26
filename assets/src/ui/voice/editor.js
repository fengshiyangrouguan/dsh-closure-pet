import { controls, base, request, upload } from './api.js'
import { mono, moveEdge, peaks, trimSilence, draw } from './waveform.js'

export function makeEditor(React) {
  const { createElement: h, useRef, useEffect, useState } = React
  const { button, row } = controls(React)
  return function Editor({ clip, close, saved, run, busy }) {
    const canvas = useRef(null),
      drag = useRef(null),
      source = useRef(null)
    const [audio, setAudio] = useState(null),
      [range, setRange] = useState([0, 0]),
      [error, setError] = useState('')
    function stop() {
      source.current?.stop()
      source.current = null
    }
    useEffect(() => {
      const controller = new AbortController()
      let ctx
      async function read() {
        const res = await fetch(base + 'audio/' + clip.previous, { signal: controller.signal })
        if (!res.ok) throw Error('音频不可用，请刷新语音库。')
        const bytes = await res.arrayBuffer()
        if (controller.signal.aborted) return
        ctx = new AudioContext({ sampleRate: new DataView(bytes).getUint32(24, true) })
        const buffer = await ctx.decodeAudioData(bytes)
        if (controller.signal.aborted) return
        const samples = mono(buffer)
        setRange([0, samples.length])
        setAudio({ ctx, samples, buffer, heights: peaks(samples, 900) })
      }
      read().catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      return () => {
        controller.abort()
        stop()
        ctx?.close()
      }
    }, [clip.previous])
    useEffect(() => {
      if (audio) draw(canvas.current, audio.heights, range, audio.samples.length)
    }, [audio, range])
    if (!audio) return row(error || '解码音频中…', button('返回', close))
    const { ctx, samples, buffer } = audio,
      n = samples.length,
      rate = buffer.sampleRate
    const seconds = (x) => (x / rate).toFixed(3) + ' s'
    const edge = (i, x) => {
      stop()
      setRange((old) => moveEdge(old, i, x, n, Math.ceil(rate / 100)))
    }
    function pointer(e) {
      const rect = canvas.current.getBoundingClientRect()
      const x = ((e.clientX - rect.left) * n) / rect.width
      if (e.type === 'pointerdown') {
        canvas.current.setPointerCapture(e.pointerId)
        drag.current = x < (range[0] + range[1]) / 2 ? 0 : 1
      }
      if (drag.current !== null) edge(drag.current, x)
    }
    async function play([a, b]) {
      await ctx.resume()
      stop()
      const node = (source.current = ctx.createBufferSource())
      node.buffer = buffer
      node.connect(ctx.destination)
      node.start(0, a / rate, (b - a) / rate)
    }
    return h(
      'section',
      null,
      h('strong', null, '剪切 · ' + clip.textZh),
      h('p', null, '拖动金色边界或使用下方滑块。保存后仍可恢复首次原声。'),
      h('canvas', {
        width: 900,
        height: 140,
        ref: canvas,
        style: { width: '100%', touchAction: 'none', cursor: 'ew-resize' },
        onPointerDown: pointer,
        onPointerMove: pointer,
        onLostPointerCapture: () => {
          drag.current = null
        },
      }),
      ...range.map((value, i) =>
        h(
          'label',
          { key: i, className: 'cv-row' },
          i ? '结束' : '开始',
          h('input', { type: 'range', min: 0, max: n, value, onChange: (e) => edge(i, +e.target.value) }),
          seconds(value),
        ),
      ),
      row(
        button('播放全文', () => run(() => play([0, n]))),
        button('播放选区 · ' + seconds(range[1] - range[0]), () => run(() => play(range))),
        button('停止', stop),
        button('去首尾静音', () => {
          stop()
          const next = trimSilence(samples, rate)
          if (next) setRange(next)
          setError(next ? '' : '未检测到有效声音，已保留原选区。')
        }),
        button('重置', () => {
          stop()
          setRange([0, n])
          setError('')
        }),
      ),
      h('small', null, '首尾停顿过长？点击「去首尾静音」自动调整选区，试听确认后再保存。'),
      error,
      row(
        button('取消', close, busy),
        button(
          '保存选区并绑定',
          () =>
            run(async () => {
              stop()
              await request('clips', 'PUT', upload(clip, samples, rate, ...range))
              await saved()
              close()
            }),
          busy,
          'primary',
        ),
      ),
    )
  }
}
