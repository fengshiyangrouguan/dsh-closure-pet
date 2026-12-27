import { PREFIX } from '../../core/env.js'
import { pcm16 } from './waveform.js'
export const base = PREFIX + '/voice/'
const messages = {
  PRTS_MANUAL_IMPORT_REQUIRED: 'PRTS 目前需手动导入，请选择本地音频并填写逐字稿。',
  CLIP_CHANGED: '原文件已变化，请刷新语音库后重新操作。',
  INVALID_TICKET: '目录授权已过期，请重新选择。',
  LOCAL_ORIGIN_REQUIRED: '请从本机 DSH 的同源页面操作。',
  INVALID_WAV: '音频格式不支持，请换一个文件。',
  QUEUE_FULL: '队列已满，请先处理候选。',
  REFERENCE_NOT_FOUND: '参考素材已删除，请重新选择。',
  ROOT_EXISTS: '安装目录已存在，不会覆盖。',
  JOB_NOT_FOUND: '任务已过期，请重新生成。',
}
export async function request(path, method = 'GET', data) {
  const form = data instanceof FormData
  const response = await fetch(base + path, {
    method,
    cache: 'no-store',
    headers: {
      ...(method !== 'GET' && { 'X-DSH-Voice': '1' }),
      ...(!form && data && { 'Content-Type': 'application/json' }),
    },
    body: form ? data : JSON.stringify(data),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw Object.assign(Error(messages[result?.error] || result?.error || `请求失败 (${response.status})`), {
      status: response.status,
    })
  return result
}
export function upload(fields, samples, rate, ...range) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  form.set('audio', new Blob([pcm16(samples, rate, ...range)], { type: 'audio/wav' }), 'clip.wav')
  return form
}
export const langName = (lang) => (lang === 'ja' ? '日语' : '中文')
export function controls({ createElement: h }) {
  return {
    button: (label, onClick, disabled = false, className = '') =>
      h('button', { type: 'button', onClick, disabled, className }, label),
    row: (...children) => h('div', { className: 'cv-row' }, ...children),
    player: (path) =>
      h('audio', {
        key: path,
        src: base + path,
        controls: true,
        preload: path.startsWith('jobs/') ? 'metadata' : 'none',
        onPlay: (e) =>
          e.target
            .closest('dialog')
            ?.querySelectorAll('audio')
            .forEach((a) => {
              if (a !== e.target) a.pause()
            }),
      }),
    language: (value, change) =>
      h(
        'select',
        { 'aria-label': '语言', value, onChange: (e) => change(e.target.value) },
        ...['zh', 'ja'].map((lang) => h('option', { key: lang, value: lang }, langName(lang))),
      ),
  }
}
