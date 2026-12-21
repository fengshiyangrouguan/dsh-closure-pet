// 宿主状态轮询与事件分发（3.0）：只把 /state 翻译成 conditions 和事实事件。
// 动画选择、优先级、排队、通知都在 anim/machine + runtime。

import { PREFIX, SIZE_MIN, SIZE_MAX, BUBBLE_SCALE_MIN, BUBBLE_SCALE_MAX, SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX } from '../core/env.js'
import { HAPPY_CHANCE } from '../anim/library.js'
import { normalizePlateMetrics } from '../shared/protocol.js'
import { normalizeSchedule, OFFWORK_RE } from '../shared/work-schedule.js'

export function createState(deps) {
  var runtime = deps.runtime
  var refreshBubble = deps.refreshBubble
  var scheduleStartup = deps.scheduleStartup
  var settings = deps.settings
  var saveSettings = deps.saveSettings
  var layout = deps.layout
  var repositionForAnchor = deps.repositionForAnchor
  var resolveFlip = deps.resolveFlip
  var applyOpacity = deps.applyOpacity
  var applyPlate = deps.applyPlate
  var isBubbleShown = deps.isBubbleShown
  var getPendingInteractions = deps.getPendingInteractions
  var showApproval = deps.showApproval

  var pollTimer = 0
  var pollTimerMs = 0
  var lastState = null
  var toolPlayTimes = []
  var TOOL_MIN_GAP = 1200
  var TOOL_WINDOW = 10000
  var TOOL_WINDOW_MAX = 3

  function canTool() {
    var now = Date.now()
    toolPlayTimes = toolPlayTimes.filter(function (t) { return now - t < TOOL_WINDOW })
    var last = toolPlayTimes.length ? toolPlayTimes[toolPlayTimes.length - 1] : 0
    if (now - last < TOOL_MIN_GAP) return false
    if (toolPlayTimes.length >= TOOL_WINDOW_MAX) return false
    toolPlayTimes.push(now)
    return true
  }

  function applyState(s) {
    if (!s || typeof s !== 'object') return
    var prev = lastState
    lastState = s
    runtime.setSnapshot(s)
    // 桌面副窗的本地服务在 /state 中同步 DSH 设置页改动。
    if (s.config?.workSchedule) settings.workSchedule = normalizeSchedule(s.config.workSchedule, settings.workSchedule)
    if (typeof s.config?.offwork === 'string' && OFFWORK_RE.test(s.config.offwork)) settings.offwork = s.config.offwork

    if (showApproval) {
      var approvals = Array.isArray(s.pendingApprovals) ? s.pendingApprovals : []
      var interactions
      try { interactions = getPendingInteractions?.() } catch (err) {}
      if (interactions && typeof interactions.get === 'function') {
        approvals = approvals.filter(function (approval) {
          var interaction = interactions.get(approval.sessionId)
          return interaction?.kind === 'approval' && interaction.answerable !== false
            && (!approval.callId || !interaction.callId || approval.callId === interaction.callId)
        })
      }
      showApproval(approvals[0], approvals.length)
    }

    var mode = s.work && s.work.mode
    var low = !!(s.balance && s.balance.low)
    runtime.setConditions({ low: low, work: mode || 'idle' })

    if (!prev) {
      scheduleStartup(s.period === 'peak', low)
    } else {
      if (s.tools && prev.tools) {
        if (s.tools.ok > prev.tools.ok && Math.random() <= HAPPY_CHANCE && canTool()) {
          runtime.fire('tool-success')
        }
        if (s.tools.fail > prev.tools.fail && canTool()) {
          runtime.fire('tool-fail')
        }
      }

      var prevErr = (prev.errors && prev.errors.count) || 0
      var curErr = (s.errors && s.errors.count) || 0
      if (curErr > prevErr) runtime.fire('error')

      if (s.topUpSeq > prev.topUpSeq) runtime.fire('credited')

      var prevTurn = (prev.turnEnd && prev.turnEnd.seq) || 0
      var curTurn = (s.turnEnd && s.turnEnd.seq) || 0
      if (curTurn > prevTurn) {
        var kind = (s.turnEnd && s.turnEnd.kind) || 'completed'
        // completed 不再弹空白信息气泡：当前交互/事件气泡有自己的时长，
        // 由 bubble 自己关闭，避免语音还没播完就被这里覆盖。
        if (kind !== 'completed') {
          runtime.fire('turn-interrupted')
        }
      }

      if (s.periodSeq > prev.periodSeq) {
        runtime.fire(s.period === 'peak' ? 'peak_time' : 'valley_time')
      }
    }

    if (isBubbleShown()) refreshBubble()
  }

  function pollState() {
    fetch(PREFIX + '/state', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null })
      .then(function (s) { try { applyState(s) } catch (err) {} })
      .catch(function () {})
  }

  function startPolling() {
    pollState()
    setPollInterval(1000)
  }

  function setPollInterval(ms) {
    if (pollTimer && pollTimerMs === ms) return
    if (pollTimer) clearInterval(pollTimer)
    pollTimerMs = ms
    pollTimer = setInterval(pollState, ms)
  }

  function loadHostConfig() {
    fetch(PREFIX + '/config', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null })
      .then(function (cfg) {
        var s = cfg && cfg.settings
        if (!s) return
        if (s.mirror === 'auto' || s.mirror === 'always' || s.mirror === 'never') settings.mirror = s.mirror
        if (isFinite(Number(s.size))) settings.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Number(s.size)))
        if (typeof s.enabled === 'boolean') settings.enabled = s.enabled
        if (typeof s.desktopWindow === 'boolean') settings.desktopWindow = s.desktopWindow
        if (typeof s.bubble === 'boolean') settings.bubble = s.bubble
        if (isFinite(Number(s.bubbleScale))) settings.bubbleScale = Math.min(BUBBLE_SCALE_MAX, Math.max(BUBBLE_SCALE_MIN, Number(s.bubbleScale)))
        if (typeof s.bubbleTiers === 'boolean') settings.bubbleTiers = s.bubbleTiers
        if (isFinite(Number(s.snapStrength))) settings.snapStrength = Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, Number(s.snapStrength)))
        if (isFinite(Number(s.opacity))) settings.opacity = Math.min(1, Math.max(0.3, Number(s.opacity)))
        if (typeof s.sound === 'boolean') settings.sound = s.sound
        if (isFinite(Number(s.volume))) settings.volume = Math.min(1, Math.max(0, Number(s.volume)))
        if (typeof s.voice === 'boolean') settings.voice = s.voice
        if (s.voiceLang === 'zh' || s.voiceLang === 'ja') settings.voiceLang = s.voiceLang
        if (isFinite(Number(s.voiceVolume))) settings.voiceVolume = Math.min(1, Math.max(0, Number(s.voiceVolume)))
        if (isFinite(Number(s.lowThreshold))) settings.lowThreshold = Math.min(1000000, Math.max(0, Number(s.lowThreshold)))
        if (isFinite(Number(s.idleChatterMinutes))) settings.idleChatterMinutes = Math.min(1440, Math.max(0, Number(s.idleChatterMinutes)))
        else if (isFinite(Number(s.idleChatterMs))) settings.idleChatterMinutes = Math.min(1440, Math.max(0, Number(s.idleChatterMs) / 60000))
        if (isFinite(Number(s.idleChatterChance))) settings.idleChatterChance = Math.min(1, Math.max(0, Number(s.idleChatterChance)))
        if (typeof s.plate === 'boolean') settings.plate = s.plate
        if (typeof s.schedulePlate === 'boolean') settings.schedulePlate = s.schedulePlate
        if (typeof s.pomodoroPlate === 'boolean') settings.pomodoroPlate = s.pomodoroPlate
        if (s.platePosition === 'top' || s.platePosition === 'bottom') settings.platePosition = s.platePosition
        if (typeof s.platePositionLocked === 'boolean') settings.platePositionLocked = s.platePositionLocked
        if (Array.isArray(s.plateMetrics)) settings.plateMetrics = normalizePlateMetrics(s.plateMetrics)
        if (typeof s.bubbleClock === 'boolean') settings.bubbleClock = s.bubbleClock
        if (typeof s.offwork === 'string' && OFFWORK_RE.test(s.offwork)) settings.offwork = s.offwork
        settings.workSchedule = normalizeSchedule(s.workSchedule)
        if (s.dialogues && typeof s.dialogues === 'object') settings.dialogues = s.dialogues
        settings.hostLoaded = true
        layout()
        repositionForAnchor()
        resolveFlip()
        applyOpacity()
        if (applyPlate) applyPlate()
        if (isBubbleShown()) refreshBubble()
        if (deps.applyEnabled) deps.applyEnabled()
        saveSettings(true)
      })
      .catch(function () {})
  }

  function dispose() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = 0 }
    pollTimerMs = 0
  }

  return {
    applyState: applyState,
    pollState: pollState,
    startPolling: startPolling,
    setPollInterval: setPollInterval,
    loadHostConfig: loadHostConfig,
    getState: function () { return lastState },
    dispose: dispose,
  }
}
