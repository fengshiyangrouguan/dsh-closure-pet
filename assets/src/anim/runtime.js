// 3.0 runtime：执行状态机 effect，把 play / notice / schedule 接到真实 UI。
// 状态机本身不碰 player、bubble、定时器。

import { createMachine } from './machine.js'

export function createRuntime(deps) {
  let snapshot = null
  let lastText = ''
  const timers = new Set()
  const machine = createMachine({ target: 'idle' })
  // 显示范围切换后，隐藏的一侧必须真正停跑：不再消费事件、播放动画或延时通知。
  let active = deps.active !== false
  let epoch = 0

  const ctx = (payload) => {
    const s = snapshot || {}
    const period = s.period || (s.periodSeq && s.period) || null
    return {
      base: machine.state.base.state,
      work: machine.state.work,
      low: machine.state.low,
      period,
      balance: s.balance || null,
      spend: s.spend || null,
      dialogues: (deps.getDialogues && deps.getDialogues()) || {},
      typography: deps.getTypography ? deps.getTypography() : null,
      // 点击互动彩蛋：实时读取用户在设置页改过的概率与提示语
      rechargePin: deps.getRechargePinConfig ? deps.getRechargePinConfig() : null,
      turnEndMessage: deps.getTurnEndMessage ? deps.getTurnEndMessage() : undefined,
      // 轮次事件自带的不可变快照（amount 是 turn/end 发生时冻结的本轮花费）。
      turnEndAmount: payload && payload.amount !== undefined ? payload.amount : undefined,
      lastText,
      lastFailName: s.tools && s.tools.lastFailName,
      query: {
        current: () => ({
          balance: s.balance || null,
          period: period ? { name: period === 'peak' ? '峰时' : '谷时', key: period } : null,
          spend: s.spend || null,
        }),
      },
    }
  }

  function execute(effects) {
    for (const effect of effects) {
      if (effect.type === 'play') {
        const id = effect.id
        deps.player.play(effect.clip, {
          id: effect.id,
          loop: effect.loop,
          fade: effect.fade,
          speed: effect.speed,
          range: effect.range,
          onEnded: () => { if (active) dispatch({ type: 'CLIP_ENDED', id }) },
          onError: () => { if (active) dispatch({ type: 'CLIP_ENDED', id }) },
        })
      } else if (effect.type === 'notice') {
        let spec = null
        try { spec = effect.notice && effect.notice.build ? effect.notice.build(ctx(effect.payload)) : null } catch (err) {
          if (deps.log) deps.log('notice build failed', effect.event, err && err.message)
        }
        if (spec) {
          if (spec.text) lastText = spec.text
          if (spec.sound && deps.playSound) deps.playSound(spec.sound)
          if (deps.playVoice) {
            var spoken = spec.dialog || spec.text || ''
            if (!spoken && spec.segments) {
              var body = spec.segments.find((seg) => seg && (seg.tier === 'body' || seg.tier === undefined))
              spoken = body ? body.text : ''
            }
            if (spoken) {
              var voiceEpoch = epoch
              var voiceResult = deps.playVoice(spoken)
              if (voiceResult && typeof voiceResult.then === 'function' && deps.extendBubble) {
                voiceResult.then(function (ms) {
                  // 隐藏前发出的配音在稍后 resolve 时，不能把已经收起的气泡重新续命。
                  if (active && voiceEpoch === epoch && ms > 0) deps.extendBubble(ms + 2000)
                }).catch(function () {})
              }
            }
          }
          if (spec.pinRecharge && deps.showRechargePin) deps.showRechargePin(spec)
          else if (spec.dialog && deps.showDialog) deps.showDialog(spec.dialog)
          else if (deps.showNotice) deps.showNotice(spec, effect.event)
        }
      } else if (effect.type === 'schedule') {
        const timer = setTimeout(() => {
          timers.delete(timer)
          dispatch({ type: effect.event, id: effect.id })
        }, effect.delay)
        timers.add(timer)
      }
    }
  }

  function dispatch(event) {
    if (!active) return []
    const effects = machine.dispatch(event)
    execute(effects)
    return effects
  }

  const idleChatterMs = deps.idleChatterMs || 0
  const chatterChance = deps.idleChatterChance === undefined ? 1 : deps.idleChatterChance
  let chatterTimer = 0
  let chatterRate = chatterChance
  let chatterMs = Number(idleChatterMs) || 0
  function startChatter(ms, chance) {
    if (chatterTimer) { clearInterval(chatterTimer); chatterTimer = 0 }
    chatterMs = Number(ms) || 0
    chatterRate = chance === undefined ? chatterRate : chance
    if (active && chatterMs > 0) {
      chatterTimer = setInterval(() => {
        if (active && Math.random() <= chatterRate) dispatch({ type: 'IDLE_CHATTER_DUE' })
      }, chatterMs)
    }
  }
  startChatter(idleChatterMs, chatterChance)

  function setActive(next) {
    next = !!next
    if (active === next) return
    active = next
    epoch++
    if (!active) {
      for (const t of timers) clearTimeout(t)
      timers.clear()
      // 与主进程的 stop()+恢复流程对齐：隐藏期间旧 overlay 不会收到 CLIP_ENDED，
      // 若保留 active，切回窗口后动画和通知都会被它永久挡住。重启后从最新状态重新进入。
      machine.state.active = null
      machine.state.queue.length = 0
      machine.state.talkBlocked = false
      startChatter(chatterMs, chatterRate)
    } else {
      startChatter(chatterMs, chatterRate)
    }
  }

  return {
    machine,
    getState: () => machine.state,
    setSnapshot: (s) => { snapshot = s },
    setActive,
    isActive: () => active,
    setConditions: (cond) => dispatch({ type: 'CONDITIONS', low: !!cond.low, work: cond.work || 'idle' }),
    fire: (name, payload) => dispatch({ type: 'FIRE', name, payload }),
    click: () => { if (deps.ensureAudio) deps.ensureAudio(); return dispatch({ type: 'CLICK' }) },
    startupDue: (peak) => dispatch({ type: 'STARTUP_DUE', peak: !!peak }),
    idleChatterDue: () => dispatch({ type: 'IDLE_CHATTER_DUE' }),
    setIdleChatterConfig: (minutes, chance) => startChatter(Number(minutes) * 60000, Number(chance)),
    dispatch,
    // 旧 debug/UI 的只读投影
    get layers() {
      return {
        base: machine.state.base.state,
        work: machine.state.work,
        overlay: machine.state.active && machine.state.active.kind === 'overlay' ? machine.state.active.event : null,
        clip: machine.state.active ? machine.state.active.clip : null,
        queue: machine.state.queue.map((q) => q.name),
        target: machine.state.target,
      }
    },
    dispose: () => {
      if (chatterTimer) { clearInterval(chatterTimer); chatterTimer = 0 }
      for (const t of timers) clearTimeout(t)
      timers.clear()
    },
  }
}
