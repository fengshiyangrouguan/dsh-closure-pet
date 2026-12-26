// dsh-closure-pet — 宿主：运行时状态、花费累计、持久化、余额轮询
//
// 前端每秒拉 /state；这里用计数器（而不是布尔）让前端能识别"事件发生了几次"，
// 轮询丢一帧也不会漏。持久化写到 $DSH_HOME/.dshcl.json（node_modules 可能只读）。

import fs from 'node:fs/promises'
import path from 'node:path'

import { bjDayKey, computePeriod } from './period.js'
import { SCHEMA_VERSION, SETTINGS_DEFAULTS, normalizeStoredSettings } from '../assets/src/shared/protocol.js'

export const LOW_EXIT_RATIO = 1.2 // 退出阈值 = 10 * 1.2，带迟滞防抖
export const TOPUP_DELTA = 5      // 一次上涨超过 5 元 → 认为充值成功

export function createStore(opts) {
  const dshHome = opts.dshHome
  const configPath = path.join(dshHome, '.dshcl.json')
  const autoSave = opts.autoSave !== false
  // 进行中轮次的花费桶：key = sessionId + '\u0000' + turn。只存在内存里，不写入配置。
  // DSH 的 turn 序号按会话独立，必须带上 session 身份，否则并行会话/子 Agent 会互相串账。
  const turnSpend = new Map()
  function turnKey(sessionId, turn) {
    const sid = sessionId === null || sessionId === undefined ? '' : String(sessionId)
    return sid + '\u0000' + String(turn)
  }

  const runtime = {
    seq: 0,
    period: computePeriod(),
    periodChangedAt: 0,
    periodSeq: 0,
    workMode: 'idle',      // idle | thinking | outputting
    workSince: Date.now(),
    outputUntil: 0,
    agentRunning: false,
    tools: { ok: 0, fail: 0, lastOkAt: 0, lastFailAt: 0, lastFailName: '', lastFailMessage: '' },
    errors: { count: 0, lastAt: 0, message: '' },
    pendingApprovals: new Map(),
    turnEndSeq: 0,
    turnEnd: null,
    // 最近结束的轮次快照（有界队列）。每条在 turn/end 发生时原子记录当时的本轮花费，
    // 供前端在轮询间补发多条完成提示，并避免下一轮计费把上一轮金额覆盖。
    turnEnds: [],
    topUpSeq: 0,
    topUpAt: 0,
    balance: null,         // { ok, stale, low, total, recharge, bonus, currency, fetchedAt }
    balancePolls: 0,
    lowStreak: 0,
    lastLow: false,
    lastTotal: null,
    // —— 计费（当日花费 / 本轮花费）——
    spend: {
      day: bjDayKey(),
      today: 0,
      tokensToday: 0,
      turn: null,
      turnAmount: 0,
      turnTokens: 0,
      lastTurn: null,
      // 使用源拆分：key = provider + '\u0000' + model → { provider, model, cost, tokens }
      bySource: {},
    },
    // —— 持久化设置（前端可以改，宿主写 $DSH_HOME/.dshcl.json）——
    settings: { ...SETTINGS_DEFAULTS },
  }

  function bump() { runtime.seq = Date.now() }

  function setWork(mode) {
    if (runtime.workMode === mode) return
    runtime.workMode = mode
    runtime.workSince = Date.now()
    bump()
  }

  /**
   * 记录一次 turn/end 事件，并在此刻冻结该轮的花费（而不是让前端稍后读可变的当前 spend）。
   * 纯内存操作，不发文件 IO；events.js 的 session/event 订阅和测试都直接调用它。
   */
  function noteTurnEnd(sessionId, turn, kind, at) {
    const turnNumber = typeof turn === 'number' ? turn : null
    const key = turnNumber === null ? null : turnKey(sessionId, turnNumber)
    const bucket = key === null ? null : turnSpend.get(key)
    // 只认「同一会话 + 同一轮次」的桶：零消费的轮次没有桶，金额是 0；并发会话/子 Agent 互不影响。
    const raw = bucket ? Number(bucket.cost) : 0
    if (key !== null) turnSpend.delete(key)
    const rec = {
      seq: ++runtime.turnEndSeq,
      kind: String(kind || 'completed'),
      turn: turnNumber,
      sessionId: sessionId === null || sessionId === undefined ? '' : String(sessionId),
      at: at || Date.now(),
      amount: Number((Number.isFinite(raw) ? raw : 0).toFixed(6)),
    }
    runtime.turnEnd = rec
    runtime.turnEnds.push(rec)
    if (runtime.turnEnds.length > 64) runtime.turnEnds.splice(0, runtime.turnEnds.length - 64)
    bump()
    return rec
  }

  // ————————————————————— 计费 —————————————————————
  function noteSpend(cost, tokens, turn, source, sessionId) {
    const sp = runtime.spend
    const day = bjDayKey()
    if (sp.day !== day) {
      sp.day = day
      sp.today = 0
      sp.tokensToday = 0
      sp.bySource = {}
      turnSpend.clear()
    }
    if (typeof turn === 'number' && turn !== sp.turn) {
      if (sp.turn !== null) {
        sp.lastTurn = {
          turn: sp.turn,
          amount: Number(sp.turnAmount.toFixed(6)),
          tokens: sp.turnTokens,
        }
      }
      sp.turn = turn
      sp.turnAmount = 0
      sp.turnTokens = 0
    }
    sp.today += cost
    sp.tokensToday += tokens
    sp.turnAmount += cost
    sp.turnTokens += tokens
    if (typeof turn === 'number') {
      const key = turnKey(sessionId, turn)
      let bucket = turnSpend.get(key)
      if (!bucket) {
        bucket = { cost: 0, tokens: 0, at: Date.now() }
        turnSpend.set(key, bucket)
      }
      bucket.cost += cost
      bucket.tokens += tokens
      bucket.at = Date.now()
      // 极端情况下（很多会话从不正常结束轮次）做有界清理，防止内存无上限增长。
      if (turnSpend.size > 256) {
        let oldestKey = null
        let oldestAt = Infinity
        for (const [k, v] of turnSpend) {
          if (v.at < oldestAt) { oldestAt = v.at; oldestKey = k }
        }
        if (oldestKey !== null) turnSpend.delete(oldestKey)
      }
    }
    // 使用源（provider + model）按当日累计，供气泡脚注显示
    try {
      const provider = String((source && source.provider) || '').trim() || '未知'
      const model = String((source && source.model) || '').trim() || '未知'
      if (!sp.bySource || typeof sp.bySource !== 'object') sp.bySource = {}
      const key = provider + '\u0000' + model
      let rec = sp.bySource[key]
      if (!rec) rec = sp.bySource[key] = { provider, model, cost: 0, tokens: 0 }
      rec.cost += cost
      rec.tokens += tokens
    } catch (err) { /* 使用源统计失败不影响总额 */ }
    bump()
    if (autoSave) scheduleSave()
  }

  // ————————————————————— 配置持久化 —————————————————————
  let configSaveTimer = null
  // 写配置串行排队，不能在已有写入时直接丢掉后一次调用：总开关快速连点或
  // 旧版接口与设置页同时到达时，最后一次状态必须落盘，不能被更早的快照覆盖。
  let configWriteQueue = Promise.resolve()

  function configPayload() {
    return { version: SCHEMA_VERSION, settings: runtime.settings, spend: runtime.spend }
  }

  async function writeConfigNow() {
    const write = configWriteQueue.then(async () => {
      try {
        await fs.mkdir(dshHome, { recursive: true })
        const tmp = configPath + '.tmp'
        await fs.writeFile(tmp, JSON.stringify(configPayload(), null, 2), 'utf8')
        await fs.rename(tmp, configPath)
      } catch (err) {
        console.warn('[closure-pet] 写配置失败：' + String((err && err.message) || err))
      }
    })
    configWriteQueue = write.then(() => undefined, () => undefined)
    return write
  }

  function scheduleSave() {
    if (configSaveTimer) return
    configSaveTimer = setTimeout(() => { configSaveTimer = null; writeConfigNow() }, 1500)
  }

  async function loadConfig() {
    try {
      const raw = await fs.readFile(configPath, 'utf8')
      const cfg = JSON.parse(raw)
      const s = cfg && cfg.settings
      if (s && typeof s === 'object') {
        Object.assign(runtime.settings, normalizeStoredSettings(s, runtime.settings))
      }
      const sp = cfg && cfg.spend
      if (sp && sp.day === bjDayKey()) {
        runtime.spend.today = Number(sp.today) || 0
        runtime.spend.tokensToday = Number(sp.tokensToday) || 0
        if (sp.lastTurn) runtime.spend.lastTurn = sp.lastTurn
        if (sp.bySource && typeof sp.bySource === 'object') {
          const clean = {}
          for (const key of Object.keys(sp.bySource)) {
            const rec = sp.bySource[key]
            if (!rec || typeof rec !== 'object') continue
            clean[key] = {
              provider: String(rec.provider || '未知'),
              model: String(rec.model || '未知'),
              cost: Number(rec.cost) || 0,
              tokens: Number(rec.tokens) || 0,
            }
          }
          runtime.spend.bySource = clean
        }
      }
    } catch (err) { /* 首次启动 / 文件不存在 / 内容损坏：沿用默认值 */ }
  }

  // ————————————————————— 余额轮询 —————————————————————
  // 失败保留旧值并标 stale，绝不把失败当 0。
  const numOr = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null }
  function walletSum(list, currency) {
    return list
      .filter((w) => w && String(w.currency || 'CNY') === currency && numOr(w.balance) !== null)
      .reduce((sum, w) => sum + Number(w.balance), 0)
  }

  async function pollBalance(account) {
    if (!account || typeof account.getBalance !== 'function') {
      runtime.balance = {
        ok: false, stale: true, low: false, total: null, recharge: null, bonus: null,
        currency: 'CNY', fetchedAt: Date.now(), reason: 'no-account-service',
      }
      return
    }
    let result = null
    try {
      result = await account.getBalance({
        version: String(process.env.DSH_CLIENT_VERSION || process.env.DSH_VERSION || '') || 'unknown',
        locale: 'zh_CN',
        timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
      })
    } catch (err) {
      runtime.balance = {
        ...(runtime.balance || {}), ok: false, stale: true, fetchedAt: Date.now(),
        reason: 'getBalance error: ' + String((err && err.message) || err).slice(0, 120),
      }
      return
    }
    if (!result) {
      // 未登录：保留上一次的 low（不清零），只标记 signedOut
      runtime.balance = {
        ok: false, stale: false, low: !!runtime.lastLow, total: null, recharge: null, bonus: null,
        currency: 'CNY', fetchedAt: Date.now(), signedOut: true,
      }
      return
    }
    if (result.status !== 'ready') {
      runtime.balance = {
        ...(runtime.balance || {}), ok: false, stale: true, fetchedAt: Date.now(), reason: 'status=' + String(result.status),
      }
      return
    }

    const normal = Array.isArray(result.value) ? result.value : []
    const bonus = Array.isArray(result.bonusWallets) ? result.bonusWallets : []
    const all = normal.concat(bonus).filter((w) => w && numOr(w.balance) !== null)
    if (all.length === 0) {
      runtime.balance = {
        ...(runtime.balance || {}), ok: false, stale: true, fetchedAt: Date.now(), reason: 'no-wallets',
      }
      return
    }
    const currency = String((all.find((w) => String(w.currency) === 'CNY') || all[0]).currency || 'CNY')
    const recharge = walletSum(normal, currency)
    const bonusSum = walletSum(bonus, currency)
    const total = Number((recharge + bonusSum).toFixed(6))

    runtime.balancePolls++
    // 低余额判定：进入用单次读数（`< T` 立即算低），退出用迟滞（`>= T*1.2`）。
    // ⚠️ 不能用"连续 2 次才算低"：插件重载后 streak 归零，第一次读数会被判成
    //    low=false，前端就会误弹一次"余额恢复"。
    // 低余额阈值来自设置页；默认 10 元，退出带 1.2 倍滞回防抖。
    const threshold = Number(runtime.settings && runtime.settings.lowThreshold)
    const lowThreshold = Number.isFinite(threshold) && threshold >= 0 ? threshold : 10
    const prevLow = !!runtime.lastLow
    const low = prevLow ? total < lowThreshold * LOW_EXIT_RATIO : total < lowThreshold
    runtime.lastLow = low

    // 充值成功：相对上次读数上涨超过阈值；或从"不足"恢复
    const recovered = runtime.lastTotal !== null && (total - runtime.lastTotal) >= TOPUP_DELTA
    const recoveredFromLow = prevLow && !low
    if (recovered || recoveredFromLow) {
      runtime.topUpSeq++
      runtime.topUpAt = Date.now()
      bump()
    }
    runtime.lastTotal = total

    runtime.balance = {
      ok: true, stale: false, low,
      total, recharge: Number(recharge.toFixed(6)), bonus: Number(bonusSum.toFixed(6)),
      currency, fetchedAt: Date.now(),
    }
    bump()
  }

  return {
    runtime,
    dshHome,
    configPath,
    bump,
    setWork,
    noteSpend,
    noteTurnEnd,
    configPayload,
    writeConfigNow,
    scheduleSave,
    loadConfig,
    pollBalance,
  }
}
