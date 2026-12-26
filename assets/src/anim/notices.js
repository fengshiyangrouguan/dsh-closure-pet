// 通知类：每个 one-shot 事件自带的文本/富文本构建器。
// build(ctx) 只读上下文，可以查询余额/峰谷，也可以按 base 选对话池。

import DEFAULT_DIALOGUES from '../config/dialogues.json' with { type: 'json' }
import {
  normalizeRechargePinPrompt, rollRechargePin, TURN_END_MESSAGE_DEFAULT, formatTurnEndMessage,
} from '../shared/protocol.js'

function pool(ctx, key, fallback) {
  const list = ctx && ctx.dialogues && ctx.dialogues[key]
  if (Array.isArray(list) && list.length) return list
  return fallback || []
}

function pick(list, avoid) {
  if (!list.length) return ''
  if (list.length === 1) return list[0]
  let out = list[Math.floor(Math.random() * list.length)]
  if (out === avoid) out = list[(list.indexOf(out) + 1) % list.length]
  return out
}

function current(ctx) {
  if (ctx && ctx.query && typeof ctx.query.current === 'function') {
    try { return ctx.query.current() || {} } catch (err) {}
  }
  return {}
}

function money(n) {
  if (!isFinite(Number(n))) return '—'
  return '¥' + Number(n).toFixed(2)
}

function simple(text, sound) {
  return text ? { text: String(text), sound: sound || undefined } : null
}

export class CreditedNotice {
  build(ctx) {
    const cur = current(ctx)
    const text = pick(pool(ctx, 'credited', DEFAULT_DIALOGUES.credited), ctx.lastText)
    return {
      segments: [
        { text: '可露希尔', tier: 'title' },
        { text: text, tier: 'body' },
        { text: '余额 ' + money(cur.balance && cur.balance.total), tier: 'number' },
      ],
      sound: 'coin',
    }
  }
}

export class ValleyTimeNotice {
  build(ctx) {
    const text = pick(pool(ctx, 'valleyTime', DEFAULT_DIALOGUES.valleyTime), ctx.lastText)
    return simple(text)
  }
}

export class PeakTimeNotice {
  build(ctx) {
    const text = pick(pool(ctx, 'peakTime', DEFAULT_DIALOGUES.peakTime), ctx.lastText)
    return simple(text)
  }
}

export class LowBalanceNotice {
  build(ctx) {
    const text = pick(pool(ctx, 'lowBalance', DEFAULT_DIALOGUES.lowBalance), ctx.lastText)
    return simple(text, 'fail')
  }
}

export class InterruptedNotice {
  build(ctx) {
    const text = pick(pool(ctx, 'turnInterrupted', DEFAULT_DIALOGUES.turnInterrupted), ctx.lastText)
    return simple(text, 'turnfail')
  }
}

export class ErrorNotice {
  build(ctx) {
    const text = pick(pool(ctx, 'error', DEFAULT_DIALOGUES.error), ctx.lastText)
    return simple(text, 'turnfail')
  }
}

/** 每轮工作任务正常结束：把提示语里的 &任务消耗金额& 替换为本轮实际花费。 */
export class TurnCompleteNotice {
  build(ctx) {
    const spend = ctx && ctx.spend
    const amount = ctx && ctx.turnEndAmount !== undefined ? Number(ctx.turnEndAmount) : Number(spend && spend.turnAmount)
    const template = ctx && ctx.turnEndMessage !== undefined ? ctx.turnEndMessage : TURN_END_MESSAGE_DEFAULT
    const text = formatTurnEndMessage(template, amount)
    return text ? { text } : null
  }
}

export class ToolFailNotice {
  build(ctx) {
    const name = ctx && ctx.lastFailName ? '：' + ctx.lastFailName : ''
    return simple('工具调用失败' + name, 'fail')
  }
}

export class InteractNotice {
  build(ctx) {
    // 充值余额彩蛋先于普通点击台词判定：命中后由气泡固定展示金额，直到点气泡收起。
    const cur = current(ctx)
    const pinCfg = ctx && ctx.rechargePin
    if (pinCfg && rollRechargePin(pinCfg.chance, cur.balance)) {
      const prompt = normalizeRechargePinPrompt(pinCfg.prompt)
      return { pinRecharge: true, prompt, dialog: prompt, sound: 'click' }
    }
    // 通用池 + 当前基础状态对应池；三种状态各有一份从闲时对话增量复制的池。
    const stateKey = ctx && ctx.base === 'sad' ? 'interactSadIdle'
      : ctx && ctx.base === 'think' ? 'interactThinkIdle'
        : 'interactIdle'
    const common = pool(ctx, 'interact', DEFAULT_DIALOGUES.interact)
    const statePool = pool(ctx, stateKey, DEFAULT_DIALOGUES[stateKey] || [])
    const seen = new Set(common)
    const all = common.concat(statePool.filter((text) => !seen.has(text)))
    const body = pick(all, ctx.lastText)
    // 交给气泡的“对话 + 完整信息”混合模式：对话第一行，后面接余额/花费/峰谷。
    return body ? { dialog: body, sound: 'click' } : null
  }
}

export class IdleChatterNotice {
  build(ctx) {
    // 三个基础状态各一份池，不合并。
    const key = ctx && ctx.base === 'sad' ? 'sadIdle' : ctx && ctx.base === 'think' ? 'thinkIdle' : 'idle'
    const text = pick(pool(ctx, key, DEFAULT_DIALOGUES[key] || []), ctx.lastText)
    return text ? { text } : null
  }
}
