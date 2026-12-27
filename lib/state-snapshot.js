// dsh-closure-pet — 宿主实时状态快照
//
// DSH 窗口内直接由 /state 返回；桌面桌宠由 presence 把同一份快照推送给回环 helper，
// 让两个显示范围共用完全相同的点击互动、余额彩蛋与峰谷贴纸数据。

import { SCHEMA_VERSION } from '../assets/src/shared/protocol.js'
import { nextPeriodChangeAt, holidaysOutdated, HOLIDAY_VALLEY } from './period.js'

export function buildPetState(runtime) {
  return {
    seq: runtime.seq,
    schemaVersion: SCHEMA_VERSION,
    ts: Date.now(),
    period: runtime.period,
    periodSeq: runtime.periodSeq,
    periodChangedAt: runtime.periodChangedAt,
    periodNextChangeAt: nextPeriodChangeAt(),
    periodHolidays: Object.keys(HOLIDAY_VALLEY),
    holidaysOutdated: holidaysOutdated(),
    work: { mode: runtime.workMode, since: runtime.workSince },
    tools: { ...runtime.tools },
    errors: { ...runtime.errors },
    pendingApprovals: [...runtime.pendingApprovals.values()],
    turnEnd: { seq: runtime.turnEndSeq, ...(runtime.turnEnd || {}) },
    turnEnds: runtime.turnEnds.slice(-64),
    topUpSeq: runtime.topUpSeq,
    topUpAt: runtime.topUpAt,
    agentRunning: runtime.agentRunning,
    balance: runtime.balance,
    spend: {
      day: runtime.spend.day,
      today: Number(runtime.spend.today.toFixed(6)),
      tokensToday: runtime.spend.tokensToday,
      turn: runtime.spend.turn,
      turnAmount: Number(runtime.spend.turnAmount.toFixed(6)),
      turnTokens: runtime.spend.turnTokens,
      lastTurn: runtime.spend.lastTurn,
      sources: Object.keys(runtime.spend.bySource || {})
        .map((k) => {
          const r = runtime.spend.bySource[k] || {}
          return {
            provider: String(r.provider || '未知'),
            model: String(r.model || '未知'),
            cost: Number(Number(r.cost || 0).toFixed(6)),
            tokens: Number(r.tokens) || 0,
          }
        })
        .filter((r) => r.cost > 0)
        .sort((a, b) => b.cost - a.cost)
        .slice(0, 8),
    },
    config: { lowThreshold: Number(runtime.settings.lowThreshold) || 10 },
  }
}
