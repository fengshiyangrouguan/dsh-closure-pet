import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SETTINGS_DEFAULTS, RECHARGE_PIN_PROMPT_DEFAULT, RECHARGE_PIN_PROMPT_MAX,
  TURN_END_MESSAGE_DEFAULT, TURN_END_MESSAGE_MAX, TURN_END_AMOUNT_TOKEN,
  APPROVAL_PROMPT_DEFAULT, APPROVAL_PROMPT_MAX,
} from '../assets/src/shared/protocol.js'
import { makeSettingsSection } from '../assets/src/ui/settings-page.js'

const h = (type, props, ...children) => {
  const flat = children.flat()
  return { type, props: { ...(props || {}), children: flat.length === 1 ? flat[0] : flat } }
}
const React = {
  createElement: h,
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  // 故意不提供 useEffect：渲染测试只关心控件树；首次配置加载由 live UI 验证。
}

function expand(node, out = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return out
  if (Array.isArray(node)) { for (const n of node) expand(n, out); return out }
  if (typeof node !== 'object') return out
  if (typeof node.type === 'function') {
    expand(node.type(node.props || {}), out)
    return out
  }
  out.push(node)
  expand(node.props && node.props.children, out)
  return out
}

function textOf(nodes) {
  const out = []
  function walk(node) {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) { for (const n of node) walk(n); return }
    if (typeof node !== 'object') { out.push(String(node)); return }
    walk(node.props && node.props.children)
  }
  for (const node of nodes) walk(node)
  return out.join(' ')
}

function render() {
  const setCalls = []
  const puts = []
  let previews = 0
  let pinPreviews = 0
  globalThis.window = {
    __dshClosurePet: {
      settings: { ...SETTINGS_DEFAULTS },
      setSettings: (patch, persist) => setCalls.push({ patch, persist }),
      previewBubble: () => { previews++ },
      previewRechargePin: () => { pinPreviews++; return true },
    },
  }
  globalThis.fetch = (url, opts) => {
    puts.push({ url, method: opts.method, body: JSON.parse(opts.body) })
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
  }
  const Section = makeSettingsSection(React)
  const nodes = expand(Section({ close: () => {} }))
  return {
    nodes, setCalls, puts, previews: () => previews, pinPreviews: () => pinPreviews,
    byLabel: (label) => nodes.find((n) => n.props && n.props['aria-label'] === label),
    inputLabelStarting: (prefix) => nodes.find((n) => n.props && n.props.type === 'range' && String(n.props['aria-label'] || '').startsWith(prefix)),
    buttons: (label) => nodes.filter((n) => n.props && n.props.type === 'button' && String(n.props['aria-label'] || '').startsWith(label + '：')),
    input: (fn) => nodes.find((n) => n.props && n.props.type && fn(n.props)),
  }
}

test('DSH 设置页：只有气泡字号控件（无宽/高），并有本轮结束提示语及原有彩蛋控件', () => {
  const view = render()
  const text = textOf(view.nodes)
  for (const label of [
    '气泡字号', '小 50% / 中 75% / 大 100%（上限）', '在 50%–100% 间微调；气泡随字号自动缩放',
    '更多层次的字体视觉效果', '关闭后所有文字字号相同',
    '每轮工作任务结束提示', '本轮结束提示语', '占位符：&任务消耗金额&', '点击气泡或 × 收起；&任务消耗金额& 会替换为本轮实际花费，留空则不显示',
    '待审核提醒提示语', '审核提示语', '收到权限申请时显示，审核结束后自动收起。', '留空恢复默认；最多 120 字',
    '点击互动 · 充值余额彩蛋', '固定显示余额的概率', '余额提示语',
    '点击桌宠时按概率固定显示充值余额（不含赠送额度），点击气泡或 × 收起。', '0 关闭，100 每次触发',
    '显示在充值金额下方', '预览充值余额气泡',
  ]) assert.ok(text.includes(label), '设置页缺少：' + label)
  for (const detail of [
    '仅保留字号调节', '100% 等于现版默认字号', '不截断、不用滚轮', '标点不会落在新行行首',
    '固定气泡会一直显示', '仅统计充值额度', '直到点击气泡或右上角的 × 按钮收起', '0 = 关闭，100 = 每次点击都触发',
    '留空则只显示标题与金额', '三种状态各有一份独立的闲时对话池',
  ]) assert.equal(text.includes(detail), false, '设置页不应再堆叠实现细节：' + detail)
  assert.ok(view.byLabel('气泡字号'), '缺少字号分组')
  const ranges = view.nodes.filter((n) => n.props && n.props.type === 'range')
  assert.equal(ranges.length, 1, '设置页只保留一个气泡字号滑杆')
  assert.equal(ranges[0].props['aria-label'], '气泡字号百分比（最大 100%）')
  assert.equal(ranges[0].props.min, 50)
  assert.equal(ranges[0].props.max, 100)
  assert.equal(ranges[0].props.step, 1)
  assert.equal(ranges[0].props.value, 100)
  assert.equal(view.byLabel('气泡宽度'), undefined, '宽度调节分组已取消')
  assert.equal(view.byLabel('气泡高度'), undefined, '高度调节分组已取消')
  assert.equal(view.inputLabelStarting('气泡宽度'), undefined)
  assert.equal(view.inputLabelStarting('气泡高度'), undefined)
  assert.equal(view.buttons('气泡宽度').length + view.buttons('气泡高度').length, 0)
  const buttons = view.buttons('气泡字号')
  assert.deepEqual(buttons.map((b) => b.props.children), ['小', '中', '大'])
  assert.deepEqual(buttons.map((b) => b.props['aria-pressed']), [false, false, true])

  const probability = view.input((p) => p.type === 'number' && p.max === 100)
  assert.ok(probability, '缺少概率输入框')
  assert.equal(probability.props.value, 5, '默认概率展示为 5%')
  assert.equal(probability.props.min, 0)
  assert.equal(probability.props.step, 1)
  const prompt = view.input((p) => p.type === 'text' && p.placeholder === '留空则只显示标题与金额')
  assert.ok(prompt, '缺少余额提示语输入框')
  assert.equal(prompt.props.value, RECHARGE_PIN_PROMPT_DEFAULT)
  assert.equal(prompt.props.placeholder, '留空则只显示标题与金额')
  const previewPinButton = view.nodes.find((n) => n.props && n.props.type === 'button' && n.props.children === '预览充值余额气泡')
  assert.ok(previewPinButton, '缺少手动预览固定余额气泡的按钮')
  previewPinButton.props.onClick()
  assert.equal(view.pinPreviews(), 1)
  assert.equal(view.previews(), 0, '手动预览固定余额气泡不应触发普通外观预览')
})

test('DSH 设置页：审核提示语默认使用原待审核文案，可自定义修改，留空交由运行时回退默认', () => {
  const view = render()
  const prompt = view.input((p) => p.type === 'text' && p.placeholder === '留空恢复默认提示语')
  assert.ok(prompt, '缺少审核提示语输入框')
  assert.equal(prompt.props.value, APPROVAL_PROMPT_DEFAULT)
  assert.equal(prompt.props.maxLength, APPROVAL_PROMPT_MAX)
  prompt.props.onChange({ target: { value: '请博士先过目这份申请' } })
  assert.deepEqual(view.setCalls.at(-1), { patch: { approvalPrompt: '请博士先过目这份申请' }, persist: false })
  assert.deepEqual(view.puts.at(-1).body, { settings: { approvalPrompt: '请博士先过目这份申请' } })
  assert.equal(view.previews(), 0, '修改审核提示语不应主动弹气泡')
  prompt.props.onChange({ target: { value: '' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { approvalPrompt: '' })
  prompt.props.onChange({ target: { value: '甲'.repeat(APPROVAL_PROMPT_MAX + 20) } })
  assert.equal(view.setCalls.at(-1).patch.approvalPrompt.length, APPROVAL_PROMPT_MAX, '过长输入只提交到上限')
})

test('DSH 设置页：本轮结束提示语默认等于指定原文，可自定义修改（含占位符），空值可留空', () => {
  const view = render()
  assert.equal(TURN_END_MESSAGE_DEFAULT, '博士！工作完成了！一共消费&任务消耗金额&，欢迎下次光临哦~')
  const message = view.input((p) => p.type === 'text' && p.maxLength === TURN_END_MESSAGE_MAX)
  assert.ok(message, '缺少本轮结束提示语输入框')
  assert.equal(message.props.value, TURN_END_MESSAGE_DEFAULT)
  assert.equal(message.props.placeholder, '留空则不显示本轮结束气泡')
  assert.ok(textOf(view.nodes).includes('占位符：' + TURN_END_AMOUNT_TOKEN))
  message.props.onChange({ target: { value: '本轮完成啦！&任务消耗金额&，下次再来！' } })
  assert.deepEqual(view.setCalls.at(-1), { patch: { turnEndMessage: '本轮完成啦！&任务消耗金额&，下次再来！' }, persist: false })
  assert.deepEqual(view.puts.at(-1).body, { settings: { turnEndMessage: '本轮完成啦！&任务消耗金额&，下次再来！' } })
  assert.equal(view.previews(), 0, '修改结束提示语不应主动弹普通气泡')
  message.props.onChange({ target: { value: '' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { turnEndMessage: '' })
  assert.equal(message.props.maxLength, TURN_END_MESSAGE_MAX)
})

test('DSH 设置页：字号滑杆/挡位更新 bubbleFontSize 并只 PUT 改动字段，不再提交宽高', () => {
  const view = render()
  const fontSize = view.inputLabelStarting('气泡字号')
  fontSize.props.onChange({ target: { value: '63' } })
  assert.deepEqual(view.setCalls.at(-1), { patch: { bubbleFontSize: 63 }, persist: false })
  assert.equal('bubbleWidth' in view.setCalls.at(-1).patch, false)
  assert.equal('bubbleHeight' in view.setCalls.at(-1).patch, false)
  assert.equal(view.previews(), 1)
  assert.equal(view.puts.at(-1).url, '/dsh-closure/config')
  assert.equal(view.puts.at(-1).method, 'PUT')
  assert.deepEqual(view.puts.at(-1).body, { settings: { bubbleFontSize: 63 } })

  const medium = view.buttons('气泡字号').find((b) => b.props.children === '中')
  medium.props.onClick()
  assert.deepEqual(view.setCalls.at(-1).patch, { bubbleFontSize: 75 })
  assert.equal(view.previews(), 2)
  fontSize.props.onChange({ target: { value: '51' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { bubbleFontSize: 51 })
  assert.equal(view.previews(), 3)
  assert.deepEqual(view.setCalls.map((c) => Object.keys(c.patch)), [['bubbleFontSize'], ['bubbleFontSize'], ['bubbleFontSize']])
  assert.equal(view.inputLabelStarting('气泡字号').props.max, 100)
  const large = view.buttons('气泡字号').find((b) => b.props.children === '大')
  assert.equal(large.props.title, '大：100%')
})

test('DSH 设置页：概率 0–100% 映射到 0–1，余额提示语可任意修改和清空且不自动触发预览', () => {
  const view = render()
  const probability = view.input((p) => p.type === 'number' && p.max === 100)
  probability.props.onChange({ target: { value: '37' } })
  assert.deepEqual(view.setCalls.at(-1), { patch: { rechargePinChance: 0.37 }, persist: false })
  assert.equal(view.previews(), 0)
  probability.props.onChange({ target: { value: '0' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { rechargePinChance: 0 })
  view.setCalls.length = 0
  probability.props.onChange({ target: { value: '100' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { rechargePinChance: 1 })
  view.setCalls.length = 0
  probability.props.onChange({ target: { value: '999' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { rechargePinChance: 1 })
  view.setCalls.length = 0
  probability.props.onChange({ target: { value: '-5' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { rechargePinChance: 0 })

  const prompt = view.input((p) => p.type === 'text' && p.placeholder === '留空则只显示标题与金额')
  view.setCalls.length = 0
  prompt.props.onChange({ target: { value: '  新提示，博士！  ' } })
  assert.deepEqual(view.setCalls.at(-1), { patch: { rechargePinPrompt: '  新提示，博士！  ' }, persist: false })
  assert.deepEqual(view.puts.at(-1).body, { settings: { rechargePinPrompt: '  新提示，博士！  ' } })
  prompt.props.onChange({ target: { value: '' } })
  assert.deepEqual(view.setCalls.at(-1).patch, { rechargePinPrompt: '' })
  assert.equal(view.previews(), 0, '概率/提示语修改不应主动弹气泡')
})

test('DSH 设置页：一个总开关加窗口/桌面互斥范围，旧副窗按钮与同时显示说明已移除', async () => {
  const view = render()
  const text = textOf(view.nodes)
  assert.ok(text.includes('显示范围（二选一）'))
  assert.ok(text.includes('DSH 窗口内'))
  assert.ok(text.includes('桌面全局'))
  assert.ok(text.includes('关闭后隐藏桌宠；开启后仅在下方所选范围显示'))
  assert.ok(text.includes('仅显示在 DSH 窗口内'))
  assert.ok(text.includes('仅显示在桌面并保持置顶'))
  assert.ok(text.includes('仅在 DSH 窗口内显示'), '窗口模式只显示简短状态')
  assert.equal(text.includes('只有一个桌宠：开启后仅在所选范围出现，不会在 DSH 窗口与桌面同时显示。'), false, '重复的范围说明应移除')
  assert.equal(text.includes('桌面桌宠已关闭'), false, '状态不再附带重复的范围解释')
  assert.equal(text.includes('统一显示'), false)
  assert.equal(text.includes('统一总开关：开启后同时在 DSH 窗口内与桌面置顶显示'), false)
  assert.equal(text.includes('同一个开关控制两处'), false)
  assert.equal(text.includes('开启副窗'), false, '旧的独立开启副窗按钮应移除')
  assert.equal(text.includes('互不影响'), false, '两个开关互不影响的设计应移除')
  assert.equal(text.includes('未找到 Electron 运行时'), false, '不再把首次自动准备运行时显示成错误')

  const fieldset = view.byLabel('桌宠显示范围')
  assert.ok(fieldset, '缺少显示范围单选分组')
  assert.equal(fieldset.type, 'fieldset')
  const radios = view.nodes.filter((n) => n.props && n.props.type === 'radio')
  assert.deepEqual(radios.map((r) => r.props.value), ['window', 'desktop'])
  assert.deepEqual(radios.map((r) => r.props.name), ['dsh-closure-pet-display-scope', 'dsh-closure-pet-display-scope'])
  assert.deepEqual(radios.map((r) => r.props.checked), [true, false], '默认只在 DSH 窗口内显示')

  const toggleLabel = view.nodes.find((n) => n.props && n.type === 'label'
    && Array.isArray(n.props.children) && n.props.children.some((c) => c && c.props && c.props.children === '启用桌宠'))
  assert.ok(toggleLabel, '缺少唯一的总开关')
  const checkbox = toggleLabel.props.children.find((c) => c && c.props && c.props.type === 'checkbox')
  assert.ok(checkbox, '总开关缺少复选框')
  assert.equal(checkbox.props.checked, true)
  assert.equal(toggleLabel.props.children.filter((c) => c && c.props && c.props.type === 'checkbox').length, 1)
  view.setCalls.length = 0
  view.puts.length = 0
  checkbox.props.onChange({ target: { checked: false } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(view.setCalls.at(-1), { patch: { enabled: false, displayScope: 'window' }, persist: false })
  assert.deepEqual(view.puts.at(-1).body, { settings: { enabled: false, displayScope: 'window' } })
  assert.equal(view.previews(), 0, '切换总开关不应主动预览气泡')

  view.setCalls.length = 0
  view.puts.length = 0
  radios[1].props.onChange({ target: { checked: true } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(view.puts.at(-1).body, { settings: { enabled: false, displayScope: 'desktop' } }, '关闭总开关时切换范围可以安全地先隐藏再保存')
  assert.deepEqual(view.setCalls.at(-1), { patch: { enabled: false, displayScope: 'desktop' }, persist: false })
})
