import { check } from './validation.js'

const url = new URL('https://prts.wiki/api.php')
url.search = new URLSearchParams({ action: 'parse', page: '可露希尔/语音记录', prop: 'wikitext', format: 'json' })

// Split only top-level arguments; nested VoiceData templates and wiki links
// contain their own pipes. Never evaluate templates or render remote HTML.
function argumentsOf(source, start) {
  const args = []
  let depth = 0,
    from = start
  for (let i = start; i < source.length; i++) {
    const pair = source.slice(i, i + 2)
    if (pair === '{{' || pair === '[[') {
      depth++
      i++
    } else if (pair === '}}' || pair === ']]') {
      if (!depth) return [...args, source.slice(from, i).trim()]
      depth--
      i++
    } else if (source[i] === '|' && !depth) {
      args.push(source.slice(from, i).trim())
      from = i + 1
    }
  }
  return []
}

export function parseVoiceTable(source) {
  if (typeof source !== 'string') return []
  const clean = source.replace(/<!--[\s\S]*?-->/g, '')
  const table = /\{\{\s*VoiceTable\s*\|/i.exec(clean)
  if (!table) return []
  const rows = new Map()
  for (const field of argumentsOf(clean, table.index + table[0].length)) {
    const match = /^(标题|语音|台词|触发类型)\s*(\d+)\s*=\s*([\s\S]*)$/.exec(field)
    if (!match) continue
    const [, key, number, value] = match
    const id = Number(number)
    if (!Number.isSafeInteger(id)) continue
    const row = rows.get(id) || { id, title: '', filename: '', trigger: null, transcripts: { zh: null, ja: null } }
    rows.set(id, row)
    if (key === '标题') row.title = value
    if (key === '语音') row.filename = value
    if (key === '触发类型') row.trigger = value || null
    if (key === '台词') {
      for (const word of value.matchAll(/\{\{\s*VoiceData\/word\s*\|/gi)) {
        const [lang, line] = argumentsOf(value, word.index + word[0].length)
        if (lang === '中文' || lang === '日文') row.transcripts[lang === '中文' ? 'zh' : 'ja'] = line || null
      }
    }
  }
  return [...rows.values()].filter((row) => row.title && row.filename).sort((a, b) => a.id - b.id)
}

export function createPrts({ fetcher = fetch, now = Date.now, timeoutMs = 8000 } = {}) {
  let pending,
    cached,
    expires = 0
  async function load() {
    const signal = AbortSignal.timeout(timeoutMs)
    try {
      const response = await fetcher(url.href, {
        redirect: 'error',
        signal,
        headers: { 'User-Agent': 'dsh-closure-pet/3.4', Accept: 'application/json' },
      })
      check(response.ok, 'PRTS_UNAVAILABLE', 503)
      const json = await response.json()
      const items = parseVoiceTable(json?.parse?.wikitext?.['*'])
      check(items.length, 'PRTS_INVALID_TABLE', 502)
      cached = items
      expires = now() + 600000
      return items
    } catch (e) {
      if (e.publicCode) throw e
      check(false, signal.aborted ? 'PRTS_TIMEOUT' : 'PRTS_UNAVAILABLE', 503)
    }
  }
  return () => {
    if (cached && now() < expires) return Promise.resolve(cached)
    pending ||= load().finally(() => {
      pending = null
    })
    return pending
  }
}
