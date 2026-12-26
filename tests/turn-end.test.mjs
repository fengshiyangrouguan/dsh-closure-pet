import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'

import { createStore } from '../lib/store.js'

function newStore() {
  // 纯内存测试：关闭 scheduleSave，不调用 loadConfig/writeConfigNow，不创建或改动任何文件。
  return createStore({ dshHome: path.join(process.cwd(), '.unused-turn-end-home'), autoSave: false })
}

const SOURCE = { provider: 'deepseek-account', model: 'deepseek-flash' }

test('turn/end 原子快照：按会话+轮次冻结花费，之后下一轮计费不会改写旧事件', () => {
  const store = newStore()
  const { runtime } = store
  store.noteSpend(0.12, 10, 1, SOURCE, 'session-A')
  store.noteSpend(0.2, 20, 1, SOURCE, 'session-A')
  const first = store.noteTurnEnd('session-A', 1, 'completed', 1000)
  assert.deepEqual(first, { seq: 1, kind: 'completed', turn: 1, sessionId: 'session-A', at: 1000, amount: 0.32 })
  assert.deepEqual(runtime.turnEnd, first)
  assert.equal(runtime.turnEnds.length, 1)

  // 下一轮已开始计费（可变 spend.turnAmount 改变），但上一轮的结束快照必须保持 0.32。
  store.noteSpend(9.99, 999, 2, SOURCE, 'session-A')
  assert.equal(runtime.turnEnds[0].amount, 0.32)
  const second = store.noteTurnEnd('session-A', 2, 'completed', 2000)
  assert.equal(second.amount, 9.99)
  assert.equal(runtime.turnEnd.amount, 9.99)
})

test('并发会话/子 Agent 隔离：相同 turn 号不会相加，也不会互相重置或串用余额', () => {
  const store = newStore()
  // A 与 B 都从 turn 1 开始（DSH 的 turn 号按会话独立）。
  store.noteSpend(0.10, 100, 1, SOURCE, 'session-A')
  store.noteSpend(0.20, 200, 1, SOURCE, 'session-B')
  // A 的同一轮又有一次可计费消息；B 的桶不能被带偏。
  store.noteSpend(0.05, 50, 1, SOURCE, 'session-A')
  const a = store.noteTurnEnd('session-A', 1, 'completed', 100)
  const b = store.noteTurnEnd('session-B', 1, 'completed', 101)
  assert.equal(a.amount, 0.15, 'A 只能拿到 A 自己 0.10+0.05，不能混入 B 的 0.20')
  assert.equal(b.amount, 0.20, 'B 只能拿到 B 自己的 0.20')
  assert.equal(a.sessionId, 'session-A')
  assert.equal(b.sessionId, 'session-B')
  assert.deepEqual(store.runtime.turnEnds.map((e) => [e.seq, e.sessionId, e.turn, e.amount]), [
    [1, 'session-A', 1, 0.15],
    [2, 'session-B', 1, 0.2],
  ])
})

test('交错会话的不同轮次：桶互不覆盖，某一轮结束后该桶被消费', () => {
  const store = newStore()
  store.noteSpend(0.1, 1, 1, SOURCE, 'A')
  store.noteSpend(0.2, 1, 4, SOURCE, 'B')
  store.noteSpend(0.3, 1, 2, SOURCE, 'A')
  store.noteSpend(0.4, 1, 4, SOURCE, 'B')
  assert.equal(store.noteTurnEnd('A', 1, 'completed', 1).amount, 0.1)
  assert.equal(store.noteTurnEnd('B', 4, 'completed', 2).amount, 0.6)
  assert.equal(store.noteTurnEnd('A', 2, 'completed', 3).amount, 0.3)
  // 同会话同轮次已消费：再次收到（异常的重复结束事件）不能重复计数。
  assert.equal(store.noteTurnEnd('A', 2, 'completed', 4).amount, 0)
})

test('零消费的新一轮不沿用上一轮金额；轮次号不匹配/无会话标识的快照金额为 0', () => {
  const store = newStore()
  store.noteSpend(0.12, 10, 3, SOURCE, 'session-A')
  const first = store.noteTurnEnd('session-A', 3, 'completed', 100)
  assert.equal(first.amount, 0.12)
  // 第 4 轮没有任何可计费 assistant/message：不能沿用 session-A 的上一轮 0.12。
  const zero = store.noteTurnEnd('session-A', 4, 'completed', 200)
  assert.equal(zero.amount, 0)
  assert.equal(store.runtime.turnEnds[0].amount, 0.12)
  // 其他会话的同号轮次没有自己的桶，也不能借用 session-A 的金额。
  assert.equal(store.noteTurnEnd('session-B', 3, 'completed', 250).amount, 0)
  assert.equal(store.noteTurnEnd(null, 3, 'completed', 300).amount, 0)
  assert.equal(store.noteTurnEnd('session-A', null, 'completed', 301).amount, 0)
})

test('同一轮询窗口内的多次 turn/end 全部保留顺序与金额；队列有界（64）并保留最新', () => {
  const store = newStore()
  store.noteSpend(0.1, 1, 1, SOURCE, 'A')
  const a = store.noteTurnEnd('A', 1, 'completed', 10)
  const b = store.noteTurnEnd('A', 2, 'completed', 20) // 无新计费 → 0
  store.noteSpend(0.3, 3, 3, SOURCE, 'A')
  const c = store.noteTurnEnd('A', 3, 'completed', 30)
  assert.deepEqual(store.runtime.turnEnds.map((e) => [e.seq, e.kind, e.amount]), [[1, 'completed', 0.1], [2, 'completed', 0], [3, 'completed', 0.3]])
  assert.deepEqual([a.seq, b.seq, c.seq], [1, 2, 3])
  const aborted = store.noteTurnEnd('B', 1, 'aborted', 40)
  assert.equal(aborted.kind, 'aborted')
  for (let i = 0; i < 75; i++) store.noteTurnEnd('C', 50 + i, 'completed', 100 + i)
  assert.equal(store.runtime.turnEnds.length, 64)
  const lastSeq = store.runtime.turnEndSeq
  assert.equal(lastSeq, 79)
  assert.equal(store.runtime.turnEnds[0].seq, lastSeq - 63, '只保留最新 64 条，序号递增不重置')
  assert.equal(store.runtime.turnEnds.at(-1).seq, lastSeq)
  assert.equal(store.runtime.turnEnd.seq, lastSeq)
})
