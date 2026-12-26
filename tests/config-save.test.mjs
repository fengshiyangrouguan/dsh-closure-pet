import test from 'node:test'
import assert from 'node:assert/strict'

import { settings, saveSettings, isConfigBusy, getConfigRevision } from '../assets/src/core/settings.js'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('设置写回：防抖提交后释放忙碌状态，切范围的本地保存会取消旧的整包提交', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const calls = []
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/dsh-closure/config')
    assert.equal(init.method, 'PUT')
    calls.push(JSON.parse(init.body).settings)
    return { ok: true, json: async () => ({ revision: calls.length }) }
  }

  settings.hostLoaded = true
  settings.opacity = 0.83
  settings.bubbleFontSize = 75
  saveSettings(false)
  assert.equal(isConfigBusy(), true, '防抖等待期间不能启动宿主配置回读')
  saveSettings(true, true)
  assert.equal(isConfigBusy(), false, '本地保存必须取消旧定时器，不能留下永久忙碌状态')
  await wait(480)
  assert.equal(calls.length, 0, '被取消的整包保存不能再发出')
  assert.equal(settings.opacity, 0.83, '本地缓存仍然立即生效')

  // 模拟设置页连续操作：上一次防抖还没发出，后一次改值只提交最终值。
  settings.opacity = 0.61
  saveSettings(false)
  settings.opacity = 0.58
  settings.rechargePinChance = 0.27
  settings.rechargePinPrompt = '最终提示'
  saveSettings(false)
  await wait(480)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].opacity, 0.58)
  assert.equal(calls[0].rechargePinChance, 0.27)
  assert.equal(calls[0].rechargePinPrompt, '最终提示')
  assert.equal(isConfigBusy(), false, '提交完成后必须恢复，后续轮询才能合并宿主的新配置')
  assert.equal(getConfigRevision(), 1)

  // 立即提交也遵守同样的生命周期；完成后还能继续接收下一次编辑。
  settings.bubbleTiers = false
  saveSettings(true)
  assert.equal(isConfigBusy(), true)
  await wait(20)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].bubbleTiers, false)
  assert.equal(isConfigBusy(), false)
  assert.equal(getConfigRevision(), 2)
})
