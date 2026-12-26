// 宿主状态轮询与事件分发（3.0）：只把 /state 翻译成 conditions 和事实事件。
// 动画选择、优先级、排队、通知都在 anim/machine + runtime。

import { PREFIX, SIZE_MIN, SIZE_MAX, SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX } from '../core/env.js'
import { HAPPY_CHANCE } from '../anim/library.js'
import {
  normalizePlateMetrics, normalizeBubbleFontSize, normalizeRechargePinPrompt, normalizeTurnEndMessage,
  normalizeApprovalPrompt,
} from '../shared/protocol.js'
import { getConfigRevision, noteConfigRevision, isConfigBusy } from '../core/settings.js'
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
  var configTimer = 0
  var configLoading = false
  var lastConfigRevision = -1
  var watchHostConfig = deps.watchHostConfig === true
  var HOST_CONFIG_WATCH_MS = 1200
  var lastState = null
  var active = deps.active !== false
  var requestEpoch = 0
  // 已处理到的 turn/end 序号：轮询间隔内若结束了多轮，逐条补发，不只看最新一条。
  var turnCursor = 0
  var toolPlayTimes = []
  var TOOL_MIN_GAP = 1200
  var TOOL_WINDOW = 10000
  var TOOL_WINDOW_MAX = 3

  function turnEvents(s) {
    var list = Array.isArray(s && s.turnEnds) ? s.turnEnds.filter(function (e) {
      return e && typeof e === 'object' && Number.isFinite(Number(e.seq))
    }) : []
    if (!list.length && s && s.turnEnd && Number.isFinite(Number(s.turnEnd.seq))) list = [s.turnEnd]
    return list.slice().sort(function (a, b) { return Number(a.seq) - Number(b.seq) })
  }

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
    if (!active) return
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
      var baseline = turnEvents(s)
      turnCursor = Math.max(
        Number((s.turnEnd && s.turnEnd.seq) || 0),
        baseline.length ? Number(baseline[baseline.length - 1].seq) : 0,
      )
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

      // 宿主的 /state 带 turnEnds 快照队列：每个事件已在宿主端冻结当时的本轮花费。
      // 一次轮询可能跨过多轮，按序号逐条 fire；相同优先级事件会在状态机里排队依次展示。
      var ends = turnEvents(s)
      for (var ei = 0; ei < ends.length; ei++) {
        var endEvent = ends[ei]
        var endSeq = Number(endEvent.seq)
        if (!(endSeq > turnCursor)) continue
        turnCursor = endSeq
        var kind = endEvent.kind || 'completed'
        if (kind === 'completed') {
          var captured = endEvent.amount !== undefined
            ? endEvent.amount
            : (s.spend && s.spend.turnAmount)
          var amount = Number(captured)
          runtime.fire('turn-complete', {
            seq: endSeq,
            turn: endEvent.turn,
            amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
          })
        } else {
          runtime.fire('turn-interrupted')
        }
      }
      var latestTurnSeq = Number((s.turnEnd && s.turnEnd.seq) || 0)
      if (latestTurnSeq > turnCursor) turnCursor = latestTurnSeq

      if (s.periodSeq > prev.periodSeq) {
        runtime.fire(s.period === 'peak' ? 'peak_time' : 'valley_time')
      }
    }

    if (isBubbleShown()) refreshBubble()
  }

  function pollState() {
    if (!active) return
    var epoch = requestEpoch
    fetch(PREFIX + '/state', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null })
      .then(function (s) { if (active && epoch === requestEpoch) { try { applyState(s) } catch (err) {} } })
      .catch(function () {})
  }

  function startPolling() {
    if (!active) return
    pollState()
    setPollInterval(1000)
    // 桌面副窗的配置由 DSH 设置页写入文件，helper 不会把变更推给渲染进程。
    // 桌面端持续轻量重读 /config，让字号、概率、文案等修改无需重启副窗即可生效。
    if (watchHostConfig && !configTimer) {
      configTimer = setInterval(refreshHostConfig, HOST_CONFIG_WATCH_MS)
    }
  }

  function refreshHostConfig() {
    if (!watchHostConfig || !active || configLoading || isConfigBusy()) return
    configLoading = true
    Promise.resolve(loadHostConfig()).then(function () { configLoading = false }, function () { configLoading = false })
  }

  function setPollInterval(ms) {
    if (!active) {
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = 0
      pollTimerMs = 0
      return
    }
    if (pollTimer && pollTimerMs === ms) return
    if (pollTimer) clearInterval(pollTimer)
    pollTimerMs = ms
    pollTimer = setInterval(pollState, ms)
  }

  // 切换显示范围时停掉轮询并使在途响应失效；重新激活后从最新快照重新取基线，
  // 不补发隐藏期间累积的轮次、配音或气泡通知。
  function setActive(next) {
    next = !!next
    if (active === next) {
      if (next && !pollTimer) startPolling()
      return
    }
    active = next
    requestEpoch++
    if (!active) {
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = 0
      pollTimerMs = 0
      if (configTimer) clearInterval(configTimer)
      configTimer = 0
      lastState = null
      toolPlayTimes = []
    } else {
      startPolling()
    }
  }

  function loadHostConfig(force) {
    return fetch(PREFIX + '/config', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null })
      .then(function (cfg) {
        var s = cfg && cfg.settings
        if (!s) return
        var revision = Number(cfg.revision)
        if (!force && isConfigBusy()) return
        if (isFinite(revision)) {
          // 晚到的旧回包不可把刚在右键面板/设置页做的修改回滚。
          if (revision <= lastConfigRevision || revision < getConfigRevision()) return
          lastConfigRevision = revision
          noteConfigRevision(revision)
        }
        if (s.mirror === 'auto' || s.mirror === 'always' || s.mirror === 'never') settings.mirror = s.mirror
        if (isFinite(Number(s.size))) settings.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Number(s.size)))
        // 单桌宠：enabled 是总开关，displayScope 决定唯一显示位置；旧桌面镜像不参与控制。
        if (typeof s.enabled === 'boolean') settings.enabled = s.enabled
        settings.displayScope = s.displayScope === 'desktop' ? 'desktop' : 'window'
        if (typeof s.bubble === 'boolean') settings.bubble = s.bubble
        if (s.bubbleFontSize !== undefined) settings.bubbleFontSize = normalizeBubbleFontSize(s.bubbleFontSize, settings.bubbleFontSize)
        if (typeof s.bubbleTiers === 'boolean') settings.bubbleTiers = s.bubbleTiers
        if (typeof s.turnEndMessage === 'string') settings.turnEndMessage = normalizeTurnEndMessage(s.turnEndMessage)
        if (typeof s.approvalPrompt === 'string') settings.approvalPrompt = normalizeApprovalPrompt(s.approvalPrompt)
        if (isFinite(Number(s.rechargePinChance))) settings.rechargePinChance = Math.min(1, Math.max(0, Number(s.rechargePinChance)))
        if (typeof s.rechargePinPrompt === 'string') settings.rechargePinPrompt = normalizeRechargePinPrompt(s.rechargePinPrompt)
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
        if (runtime.setIdleChatterConfig) runtime.setIdleChatterConfig(settings.idleChatterMinutes, settings.idleChatterChance)
        layout()
        repositionForAnchor()
        resolveFlip()
        applyOpacity()
        if (applyPlate) applyPlate()
        if (isBubbleShown()) refreshBubble()
        if (deps.applyEnabled) deps.applyEnabled()
        if (deps.syncSettingsUi) deps.syncSettingsUi()
        // 配置以宿主为准：前端只写本地缓存，不能在启动/回包时把旧整包再 PUT 回去。
        saveSettings(true, true)
      })
      .catch(function () {})
  }

  function dispose() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = 0 }
    pollTimerMs = 0
    if (configTimer) { clearInterval(configTimer); configTimer = 0 }
  }

  return {
    applyState: applyState,
    pollState: pollState,
    startPolling: startPolling,
    setPollInterval: setPollInterval,
    loadHostConfig: loadHostConfig,
    setActive: setActive,
    getState: function () { return lastState },
    dispose: dispose,
  }
}
