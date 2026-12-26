// dsh-closure-pet — 用户设置
//
// settings 是可变对象：面板、宿主配置、默认值都直接改它的字段。
// 持久化有两份：localStorage（浏览器侧，立即生效）+ PUT /config（宿主落盘到 $DSH_HOME/.dshcl.json）。

import { PREFIX, SETTINGS_KEY } from './env.js'
import { SETTINGS_DEFAULTS, normalizeSettings, normalizeDisplayScope } from '../shared/protocol.js'

export const settings = { ...SETTINGS_DEFAULTS }

export function loadSettings() {
  try {
    var raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return
    var v = JSON.parse(raw)
    if (!v || typeof v !== 'object') return
    Object.assign(settings, normalizeSettings(v, settings))
  } catch (err) {}
}

var saveTimer = 0
var hostRevision = 0
var pendingWrites = 0
var writeQueue = Promise.resolve()

export function getConfigRevision() { return hostRevision }
export function noteConfigRevision(revision) {
  var n = Number(revision)
  if (isFinite(n) && n > hostRevision) hostRevision = n
}
export function isConfigBusy() { return pendingWrites > 0 || !!saveTimer }

export function saveSettings(immediate, localOnly) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      enabled: settings.enabled !== false,
      displayScope: normalizeDisplayScope(settings.displayScope),
      mirror: settings.mirror, size: settings.size,
      bubble: settings.bubble, bubbleFontSize: settings.bubbleFontSize, bubbleTiers: settings.bubbleTiers,
      turnEndMessage: settings.turnEndMessage,
      approvalPrompt: settings.approvalPrompt,
      rechargePinChance: settings.rechargePinChance, rechargePinPrompt: settings.rechargePinPrompt,
      snapStrength: settings.snapStrength,
      opacity: settings.opacity,
      sound: settings.sound, volume: settings.volume,
      voice: settings.voice, voiceLang: settings.voiceLang, voiceVolume: settings.voiceVolume,
      lowThreshold: settings.lowThreshold,
      idleChatterMinutes: settings.idleChatterMinutes,
      idleChatterChance: settings.idleChatterChance,
      plate: settings.plate,
      schedulePlate: settings.schedulePlate,
      pomodoroPlate: settings.pomodoroPlate,
      platePosition: settings.platePosition,
      platePositionLocked: settings.platePositionLocked,
      plateMetrics: settings.plateMetrics,
      bubbleClock: settings.bubbleClock !== false,
      offwork: settings.offwork || '17:30',
      workSchedule: settings.workSchedule,
      dialogues: settings.dialogues || {},
    }))
  } catch (err) {}
  // 同时写回宿主（$DSH_HOME/.dshcl.json），换浏览器/清缓存也能恢复
  clearTimeout(saveTimer)
  saveTimer = 0
  // 设置页自己串行提交配置时，只更新本地和 localStorage；不能再由旧的整包定时器
  // 把切换前的显示范围晚到地写回宿主，否则可能在切换过程中重新拉起旧桌宠。
  if (localOnly) return
  var push = function () {
    try {
      var payload = {
        enabled: settings.enabled !== false,
        displayScope: normalizeDisplayScope(settings.displayScope),
        mirror: settings.mirror, size: settings.size,
        bubble: settings.bubble, bubbleFontSize: settings.bubbleFontSize, bubbleTiers: settings.bubbleTiers,
        snapStrength: settings.snapStrength,
        opacity: settings.opacity,
        sound: settings.sound, volume: settings.volume,
        voice: settings.voice, voiceLang: settings.voiceLang, voiceVolume: settings.voiceVolume,
      }
      // 宿主配置还没加载时不要提交新字段，避免默认值覆盖用户已保存的文本/配置
      if (settings.hostLoaded) {
        payload.lowThreshold = settings.lowThreshold
        payload.idleChatterMinutes = settings.idleChatterMinutes
        payload.idleChatterChance = settings.idleChatterChance
        payload.plate = settings.plate
        payload.schedulePlate = settings.schedulePlate
        payload.pomodoroPlate = settings.pomodoroPlate
        payload.platePosition = settings.platePosition
        payload.platePositionLocked = settings.platePositionLocked
        payload.plateMetrics = settings.plateMetrics
        payload.bubbleClock = settings.bubbleClock !== false
        payload.offwork = settings.offwork || '17:30'
        // 每周作息只由设置页单独 PUT，避免副窗或右键面板回写过期排班。
        payload.dialogues = settings.dialogues || {}
        payload.rechargePinChance = settings.rechargePinChance
        payload.rechargePinPrompt = settings.rechargePinPrompt
        payload.turnEndMessage = settings.turnEndMessage
        payload.approvalPrompt = settings.approvalPrompt
      }
      pendingWrites++
      // 串行提交，确保慢回包不会覆盖后一次外观调整。
      writeQueue = writeQueue.then(function () {
        return fetch(PREFIX + '/config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: payload }),
        }).then(function (r) { return r.ok ? r.json() : null }).then(function (body) {
          if (body && body.revision !== undefined) noteConfigRevision(body.revision)
        }).catch(function () {}).then(function () { pendingWrites-- })
      })
    } catch (err) {}
  }
  if (immediate) push()
  else saveTimer = setTimeout(function () { saveTimer = 0; push() }, 400)
}

// 启动时合并浏览器里的旧设置（宿主配置在 boot 后由 loadHostConfig 合并）
loadSettings()
