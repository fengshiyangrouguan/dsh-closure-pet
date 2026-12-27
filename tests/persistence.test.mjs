import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createStore } from '../lib/store.js'
import {
  APPROVAL_PROMPT_DEFAULT, RECHARGE_PIN_PROMPT_DEFAULT, TURN_END_MESSAGE_DEFAULT,
} from '../assets/src/shared/protocol.js'

const testsDir = path.dirname(fileURLToPath(import.meta.url))

test('宿主持久化：保留字号/充值彩蛋，并读写每轮结束与审核提醒的可自定义提示语', async (t) => {
  // 仅使用工作区 tests/.tmp-* 临时目录；测试结束时只删除这个由测试自己创建的目录。
  const home = await fs.mkdtemp(path.join(testsDir, '.tmp-persistence-'))
  t.after(() => fs.rm(home, { recursive: true, force: true }))
  const file = path.join(home, '.dshcl.json')
  await fs.writeFile(file, JSON.stringify({
    version: 1,
    settings: {
      bubbleScale: 80,
      bubbleWidth: 77,
      bubbleHeight: 88,
      bubbleFontSize: 66,
      rechargePinChance: 0.42,
      rechargePinPrompt: '  原来的提示  ',
      turnEndMessage: '  旧的测试结束语  ',
      approvalPrompt: '  旧的审核提示  ',
    },
    spend: {},
  }))
  const store = createStore({ dshHome: home })
  await store.loadConfig()
  assert.equal(store.runtime.settings.bubbleFontSize, 66)
  assert.equal('bubbleWidth' in store.runtime.settings, false, '加载后宽/高字段被丢弃')
  assert.equal('bubbleHeight' in store.runtime.settings, false)
  assert.equal('bubbleScale' in store.runtime.settings, false)
  assert.equal(store.runtime.settings.rechargePinChance, 0.42)
  assert.equal(store.runtime.settings.rechargePinPrompt, '原来的提示')
  assert.equal(store.runtime.settings.turnEndMessage, '旧的测试结束语')
  assert.equal(store.runtime.settings.approvalPrompt, '旧的审核提示')

  store.runtime.settings.bubbleFontSize = 74
  store.runtime.settings.rechargePinChance = 0.25
  store.runtime.settings.rechargePinPrompt = '博士，省着点花！'
  store.runtime.settings.turnEndMessage = '博士！本轮一共消费&任务消耗金额&，辛苦啦！'
  store.runtime.settings.approvalPrompt = '请博士确认这份申请'
  await store.writeConfigNow()
  const saved = JSON.parse(await fs.readFile(file, 'utf8'))
  assert.equal(saved.settings.bubbleFontSize, 74)
  assert.equal('bubbleWidth' in saved.settings, false, '新配置不再保存宽度')
  assert.equal('bubbleHeight' in saved.settings, false, '新配置不再保存高度')
  assert.equal(saved.settings.rechargePinChance, 0.25)
  assert.equal(saved.settings.rechargePinPrompt, '博士，省着点花！')
  assert.equal(saved.settings.turnEndMessage, '博士！本轮一共消费&任务消耗金额&，辛苦啦！')
  assert.equal(saved.settings.approvalPrompt, '请博士确认这份申请')

  // 没有新字段的旧文件：自动得到默认字号、默认本轮结束文案；旧 bubbleScale 只映射为字号。
  const home2 = await fs.mkdtemp(path.join(testsDir, '.tmp-persistence-'))
  t.after(() => fs.rm(home2, { recursive: true, force: true }))
  await fs.writeFile(path.join(home2, '.dshcl.json'), JSON.stringify({
    version: 1,
    settings: { bubbleScale: 80, bubbleWidth: 12, bubbleHeight: 13, dialogueTurn: 'ignore-me' },
  }))
  const old = createStore({ dshHome: home2 })
  await old.loadConfig()
  assert.equal(old.runtime.settings.bubbleFontSize, 80)
  assert.equal('bubbleWidth' in old.runtime.settings, false)
  assert.equal('bubbleHeight' in old.runtime.settings, false)
  assert.equal(old.runtime.settings.rechargePinChance, 0.05)
  assert.equal(old.runtime.settings.rechargePinPrompt, RECHARGE_PIN_PROMPT_DEFAULT)
  assert.equal(old.runtime.settings.turnEndMessage, TURN_END_MESSAGE_DEFAULT)
  assert.equal(old.runtime.settings.approvalPrompt, APPROVAL_PROMPT_DEFAULT)
})
