import { PREFIX } from './core/env.js'
import { mergeManifest } from './shared/voice-manifest.js'

async function fetchIndex(path) {
  try {
    const r = await fetch(PREFIX + path, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
    const data = r.ok && await r.json()
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch { /* Offline or older host: use the other source. */ }
  return null
}

export function createVoice(getSettings) {
  let manifest, builtin, pendingBuiltin, current
  let revision = 0, playback = 0

  async function load() {
    const id = ++revision
    if (!builtin && !pendingBuiltin) {
      pendingBuiltin = fetchIndex('/assets/voice/manifest.json').then(data => {
        pendingBuiltin = null
        return builtin = data
      })
    }
    const [base, custom] = await Promise.all([builtin || pendingBuiltin, fetchIndex('/voice/manifest.json')])
    const merged = mergeManifest(base || {}, custom || {})
    if (id === revision) manifest = merged
    return merged
  }

  function stop() {
    playback++
    if (current) current.cancel()
  }

  function attempt(url, volume) {
    return new Promise(resolve => {
      const audio = new Audio(url)
      audio.volume = volume
      let ready = false
      const timer = setTimeout(fail, 3000)
      function fail() {
        clearTimeout(timer)
        if (current?.audio === audio) {
          current = null
          audio.pause()
        }
        resolve(0)
      }
      function durationReady() {
        if (ready && Number.isFinite(audio.duration) && audio.duration > 0) {
          clearTimeout(timer)
          resolve(audio.duration * 1000)
        }
      }
      current = { audio, cancel: fail }
      audio.addEventListener('loadedmetadata', durationReady)
      audio.addEventListener('error', fail)
      Promise.resolve(audio.play()).then(() => { ready = true; durationReady() }, fail)
    }).catch(() => 0)
  }

  async function play(text) {
    const s = getSettings()
    if (!s?.voice || !text) return 0
    const volume = Math.min(1, Math.max(0, Number(s.voiceVolume ?? s.volume ?? 0)))
    if (!volume) return 0
    stop()
    const id = playback
    const lang = s.voiceLang === 'ja' ? 'ja' : 'zh'
    const snapshot = await load()
    if (id !== playback) return 0
    const file = snapshot[text]?.[lang]
    if (!file) return 0
    const fallback = builtin?.[text]?.[lang]
    if (file !== fallback) {
      const ms = await attempt(PREFIX + '/voice/audio/' + encodeURIComponent(file), volume)
      if (ms || id !== playback) return ms
    }
    return fallback ? attempt(PREFIX + '/assets/voice/' + fallback, volume) : 0
  }

  function duration(text) {
    const s = getSettings()
    if (!s?.voice || !text) return 0
    const ms = Number(manifest?.[text]?.[s.voiceLang === 'ja' ? 'jaMs' : 'zhMs'])
    return Number.isFinite(ms) && ms > 0 ? ms : 0
  }

  function getState() {
    const s = getSettings()
    return { enabled: !!s?.voice, lang: s?.voiceLang === 'ja' ? 'ja' : 'zh',
      manifestReady: !!manifest, entries: manifest ? Object.keys(manifest).length : 0 }
  }
  return { play, duration, stop, getState, load, refresh: load }
}
