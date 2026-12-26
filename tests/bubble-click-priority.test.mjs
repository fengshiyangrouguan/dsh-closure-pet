import test from 'node:test'
import assert from 'node:assert/strict'
import { isBubbleInteractionTarget } from '../assets/src/input/drag.js'

test('气泡点击优先：气泡主体、文字和关闭按钮不被桌宠拖拽捕获', () => {
  const bubble = { id: 'dsh-closure-pet-bubble' }
  const targets = [
    { closest: (selector) => selector === '#dsh-closure-pet-bubble' ? bubble : null },
    { closest: (selector) => selector === '#dsh-closure-pet-bubble' ? bubble : null },
    { closest: (selector) => selector === '#dsh-closure-pet-bubble' ? bubble : null },
  ]
  for (const target of targets) assert.equal(isBubbleInteractionTarget(target), true)
})

test('气泡点击优先：桌宠本体、空目标和其他面板不占用气泡优先级', () => {
  assert.equal(isBubbleInteractionTarget({ closest: () => null }), false)
  assert.equal(isBubbleInteractionTarget(null), false)
  assert.equal(isBubbleInteractionTarget({}), false)
})
