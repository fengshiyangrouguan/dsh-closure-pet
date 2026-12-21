// 提醒与计时器一样按客户端保存。未单独设置的气泡和音量沿用原有偏好。
const KEY = 'dshcl-pomodoro-alerts-v1'

export function alertOptions(raw, settings) {
  const defaults = {
    motion: true, bubble: settings.bubble !== false, confirm: false,
    bell: settings.sound !== false, volume: settings.volume ?? 0.7, repeats: 1,
    notify: false, speech: false,
  }
  for (const key of Object.keys(defaults)) {
    const value = raw?.[key]
    if (typeof defaults[key] === 'boolean' && typeof value === 'boolean') defaults[key] = value
  }
  if (Number.isFinite(raw?.volume) && raw.volume >= 0 && raw.volume <= 1) defaults.volume = raw.volume
  if ([1, 2, 3].includes(raw?.repeats)) defaults.repeats = raw.repeats
  return defaults
}

export function alertCopy(view) {
  const rest = view.phase !== 'focus'
  return {
    event: rest ? 'focus-complete' : 'break-complete',
    title: rest ? '专注完成' : '休息结束',
    body: rest ? '博士，' + view.label + ' ' + view.durations[view.phase] + ' 分钟吧！' : '博士，准备好下一轮了吗？',
    speech: rest ? '博士，该休息一下啦！' : '博士，休息结束啦！',
  }
}

// 柔和的三音铃。用同一音频时钟排好每个音，确认后可立即停止剩余的铃声。
export function chime(ctx, volume, repeats) {
  if (!ctx || volume <= 0) return () => {}
  const notes = []
  for (let n = 0; n < repeats; n++) {
    for (const [i, frequency] of [659.25, 830.61, 987.77].entries()) {
      const time = ctx.currentTime + n * 1.6 + i * 0.16
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0, time)
      gain.gain.linearRampToValueAtTime(volume * 0.18, time + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.75)
      tone.connect(gain)
      gain.connect(ctx.destination)
      tone.start(time)
      tone.stop(time + 0.76)
      notes.push(tone)
    }
  }
  return () => { for (const tone of notes) { try { tone.stop() } catch {} } }
}

export function createPomodoroAlerts({ settings, ensureAudio, fire, bubble, env = window }) {
  let stored = {}
  try { stored = JSON.parse(env.localStorage.getItem(KEY)) || {} } catch {}
  if (typeof stored !== 'object' || Array.isArray(stored)) stored = {}
  const options = () => alertOptions(stored, settings)
  const desktop = env.__petDesktop
  const web = env.Notification
  const synth = env.speechSynthesis
  function chineseVoice() {
    try { return synth?.getVoices().find(v => v.localService && /^(zh([-_]CN|[-_]Hans|$)|cmn)/i.test(v.lang)) } catch {}
  }
  let stopSound
  let toast
  let utterance

  function quiet() {
    stopSound?.()
    stopSound = null
    if (utterance && synth.speaking && !synth.pending) synth.cancel()
    utterance = null
    toast?.close()
    toast = null
  }

  function clear() {
    quiet()
    bubble.dismissAlarm()
  }

  function set(key, value) {
    const next = alertOptions({ ...stored, [key]: value }, settings)
    if (!Object.hasOwn(next, key)) return
    stored[key] = next[key]
    try { env.localStorage.setItem(KEY, JSON.stringify(stored)) } catch {}
    if (value === false && (key === 'bubble' || key === 'confirm')) bubble.dismissAlarm()
    if (value === false && key === 'bell') stopSound?.()
    if (value === false && key === 'notify') toast?.close()
  }

  function permission() {
    if (desktop?.notifyPomodoro) return 'granted'
    return web?.permission || 'unsupported'
  }

  function activeCount() {
    const prefs = options()
    return [prefs.motion, prefs.bubble, prefs.bell && prefs.volume > 0,
      prefs.speech && chineseVoice() && settings.voiceVolume !== 0,
      prefs.notify && permission() === 'granted'].filter(Boolean).length
  }

  async function enableNotifications() {
    if (permission() === 'default') {
      try { await web.requestPermission() } catch {}
    }
    set('notify', permission() === 'granted')
    return options().notify
  }

  function trigger(view) {
    if (settings.enabled === false) return
    clear()
    const prefs = options()
    const copy = alertCopy(view)
    if (prefs.bubble) bubble.alarm(copy, prefs.confirm, quiet)
    if (prefs.motion) fire(copy.event)
    if (prefs.bell) {
      try { stopSound = chime(ensureAudio(), prefs.volume, prefs.repeats) } catch {}
    }
    if (prefs.speech) {
      try {
        const voice = chineseVoice()
        if (voice && !synth.speaking && !synth.pending) {
          const line = new env.SpeechSynthesisUtterance(copy.speech)
          line.voice = voice
          line.lang = voice.lang
          line.volume = settings.voiceVolume ?? 0.7
          line.onend = line.onerror = () => { if (utterance === line) utterance = null }
          utterance = line
          synth.speak(line)
        }
      } catch {}
    }
    if (prefs.notify && permission() === 'granted') {
      try {
        if (desktop?.notifyPomodoro) desktop.notifyPomodoro(copy.event, view.durations[view.phase])
        else toast = new web('番茄钟 · ' + copy.title, { body: copy.body, silent: true, tag: 'dshcl-pomodoro' })
      } catch {}
    }
  }

  return { options, set, trigger, clear, permission, enableNotifications, chineseVoice, activeCount }
}
