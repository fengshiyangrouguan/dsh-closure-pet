// dsh-closure-pet — 前端组合根
//
// 行为约定（沿用鲸鱼挂件）：
//   · 位移² < 9（<3px）= 点击，否则 = 拖拽
//   · 拖拽 1:1 跟手，松手 settle() 滑向吸附位（横/纵轴各按 1/4 区独立判定）
//   · 按下桌宠到松手之间「冻结」页面交互：不选区、不拖图、不悬停高亮、不点穿
//   · 一律 left/top 像素定位；位置存 localStorage['dshcl-pos']
//
// 设置项：见 core/settings.js（右键桌宠打开面板）
//
// 动画：透明视频片段 + A/B 双缓冲交叉淡化（render/video-player.js），
//   动画状态机在 anim/machine.js；本文件只做 DOM、位置、交互与装配。
//
// 模块划分：
//   core/env.js          常量 / 日志
//   core/settings.js     设置读写与持久化
//   render/hit-test.js   静态命中区（图元 → 128×108 掩码）
//   render/video-player.js 双缓冲视频播放（交叉淡化）
//   anim/library.js      片段表（路径 / 时长 / 循环 / 节奏参数）
//   anim/machine.js      注册式状态机（纯 reduce/resolve）
//   anim/runtime.js      effect 执行（player / 通知 / 定时器）
//   anim/catalog.js      基础状态 + 事件注册表
//   anim/notices.js      通知类 + 默认对话池
//   audio.js             音效（工厂）
//   ui/layout.js         位置 / 吸附 / 翻转（工厂）
//   main.js              组合根：DOM、状态机、交互、面板、轮询、开屏

import {
  PREFIX, CANVAS_W, FRAME, DRAG_THRESHOLD_SQ, SIZE_MIN, SIZE_MAX,
  SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX,
  STARTUP_DELAY, log, warn,
} from './core/env.js'
import { settings, saveSettings } from './core/settings.js'
import {
  normalizePlateMetrics, normalizeBubbleFontSize, normalizeRechargePinPrompt, RECHARGE_PIN_PROMPT_MAX,
  normalizeTurnEndMessage, normalizeApprovalPrompt, isPetVisibleOn,
} from './shared/protocol.js'
import { createPomodoroAlerts } from './core/pomodoro-alerts.js'
import { createPomodoro } from './core/pomodoro.js'
import { normalizeSchedule } from './shared/work-schedule.js'
import { HIT_MASK_W, HIT_MASK_H, HIT_GROW, HIT_FORMS, buildHitMask, maskHit } from './render/hit-test.js'
import { ANIMATION_NAMES, CLIPS } from './anim/library.js'
import { createAudio } from './audio.js'
import { createLayout } from './ui/layout.js'
import { createPanel } from './ui/panel.js'
import { createBubble } from './ui/bubble.js'
import { createSticker } from './ui/sticker.js'
import { createPlate } from './ui/plate.js'
import { createDrag } from './input/drag.js'
import { createRuntime } from './anim/runtime.js'
import DEFAULT_DIALOGUES from './config/dialogues.json' with { type: 'json' }

let configDialogues = DEFAULT_DIALOGUES
function loadDialogueConfig() {
  fetch(PREFIX + '/assets/src/config/dialogues.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null })
    .then(function (json) { if (json && typeof json === 'object') configDialogues = json })
    .catch(function () {})
}
import { createVideoPlayer } from './render/video-player.js'
import { createState } from './io/state.js'
import { createVoice } from './voice.js'

export function startPet(mountContainer, getPendingInteractions, surface) {
  if (window.__dshClosurePet) {
    // 热启用/重复挂载：先把上一实例收干净，避免旧实例挡住新实例。
    try { if (typeof window.__dshClosurePet.dispose === 'function') window.__dshClosurePet.dispose() } catch (err) {}
    try { delete window.__dshClosurePet } catch (err) { window.__dshClosurePet = undefined }
  }
  window.__dshClosurePet = { phase: 'boot' }
  var petSurface = surface === 'desktop' ? 'desktop' : 'window'

  // ————————————————————— 设置 —————————————————————
  // settings / loadSettings / saveSettings 见 core/settings.js（加载时已合并 localStorage）

  // ————————————————————— DOM —————————————————————
  var host = document.createElement('div')
  host.id = 'dsh-closure-pet'
  host.style.cssText = [
    'position:fixed', 'left:0', 'top:0',
    'z-index:2147482000', 'pointer-events:none',
    'user-select:none', 'opacity:0', 'will-change:transform',
    'transition:opacity .35s ease',
  ].join(';')

  // 舞台：固定尺寸由 layout() 写到 host 上；两路视频由播放器塞进来。
  var stage = document.createElement('div')
  stage.id = 'dsh-closure-pet-stage'
  host.appendChild(stage)

  var note = document.createElement('div')
  note.style.cssText = 'display:none;font:11px/1.4 ui-sans-serif,system-ui,"Microsoft YaHei",sans-serif;color:#ff8f8f;text-align:center;max-width:280px'
  host.appendChild(note)

  function mount() {
    if (!document.body || document.getElementById('dsh-closure-pet')) return
    var mountPoint = window.__dshClosurePetMount
    var parent = mountContainer || (mountPoint && mountPoint.container) || document.body
    parent.appendChild(host)
  }
  if (document.body) mount()
  else document.addEventListener('DOMContentLoaded', mount, { once: true })

  function fail(text) {
    window.__dshClosurePet.phase = 'failed'
    window.__dshClosurePet.error = text
    note.textContent = text
    note.style.display = 'block'
    host.style.opacity = '1'
    warn(text)
  }

  var pet = {
    current: null, segment: null, afterOverlay: null, think: null,
    interactDuration: 5.933,
    flipped: false,
    pos: null, anchor: null,
  }

  // ————————————————————— 视频播放器 —————————————————————
  var player = createVideoPlayer({
    stage: stage,
    baseUrl: PREFIX + '/assets/video/',
    log: log,
  })

  // ————————————————————— 尺寸 —————————————————————
  function layout() {
    var cssW = Math.round(CANVAS_W * settings.size)
    var cssH = Math.round(cssW * (FRAME.h / FRAME.w))
    host.style.width = cssW + 'px'
    host.style.height = cssH + 'px'
    applyPosition()
  }

  // ————————————————————— 位置 / 吸附 / 翻转 —————————————————————
  // 实现在 ui/layout.js（工厂）；这里解构出来，保持调用点不变。
  // 翻转与透明度作用在 stage 上：视频节点在 stage 内，一并镜像。
  var layoutUi = createLayout({
    host: host, canvas: stage, settings: settings, pet: pet,
    plateClearance: function () { return plateApi ? plateApi.verticalClearance() : 0 },
  })
  var size = layoutUi.size
  var clampPos = layoutUi.clampPos
  var applyPositionRaw = layoutUi.applyPosition
  function applyPosition() { applyPositionRaw(); followPlate() }
  var setFlipped = layoutUi.setFlipped
  var applyOpacity = layoutUi.applyOpacity
  var resolveFlip = layoutUi.resolveFlip
  var defaultPos = layoutUi.defaultPos
  var loadPos = layoutUi.loadPos
  var savePos = layoutUi.savePos
  var placeFromStorage = layoutUi.placeFromStorage
  var repositionForAnchorRaw = layoutUi.repositionForAnchor
  function repositionForAnchor() { repositionForAnchorRaw(); followPlate() }
  var settleRaw = layoutUi.settle
  function settle() { settleRaw(); followPlate() }

  // ————————————————————— 命中测试（静态命中区）—————————————————————
  // 图元定义与栅格化在 render/hit-test.js；这里只做屏幕坐标 → 归一化 → 镜像 → 查表。
  var hitMask = null

  function hitTest(clientX, clientY) {
    if (!hitMask) hitMask = buildHitMask()
    var rect = stage.getBoundingClientRect()
    if (!rect.width || !rect.height) return false
    var nx = (clientX - rect.left) / rect.width
    var ny = (clientY - rect.top) / rect.height
    if (pet.flipped) nx = 1 - nx
    return maskHit(hitMask, nx, ny)
  }

  // ————————————————————— 动画（3.0 注册式状态机）—————————————————————
  // 状态机只产出 play/notice/schedule effect；这里把它们接到视频、气泡与音效。
  var runtime = createRuntime({
    player: player,
    log: log,
    active: isPetVisibleOn(petSurface, settings),
    idleChatterMs: Number(settings.idleChatterMinutes || 0) * 60000,
    idleChatterChance: settings.idleChatterChance === undefined ? 1 : settings.idleChatterChance,
    ensureAudio: function () { if (audioEnsure) audioEnsure() },
    getDialogues: function () { return Object.assign({}, configDialogues, settings.dialogues || {}) },    getTypography: function () { return { tiers: settings.bubbleTiers !== false } },
    getRechargePinConfig: function () {
      return { chance: settings.rechargePinChance, prompt: settings.rechargePinPrompt }
    },
    getTurnEndMessage: function () { return settings.turnEndMessage },
    showNotice: function (spec, eventName) {
      // 每轮完成提示与余额提示一样固定展示，直到点击气泡或 × 收起。
      // 权限审核优先显示；期间完成的轮次由气泡暂存，审核关闭后继续固定展示。
      if (eventName === 'turn-complete') {
        if (spec && spec.text && bubbleApi) bubbleApi.pinTurnComplete(spec.text)
        return
      }
      if (spec && spec.segments && spec.segments.length) showBubble(spec.segments)
      else if (spec && spec.text) showBubble(spec.text)
    },
    showDialog: function (text) {
      if (bubbleApi) bubbleApi.dialog(text)
    },
    showRechargePin: function (spec) {
      return bubbleApi ? bubbleApi.pinRecharge(spec && spec.prompt) : false
    },
    playSound: function (name) { playSound(name) },
    playVoice: function (text) { return voice ? voice.play(text) : Promise.resolve(0) },
    extendBubble: function (ms) { if (bubbleApi) bubbleApi.extend(ms) },
  })

  function start() {
    host.style.opacity = '1'
    window.__dshClosurePet.phase = 'running'
    if (plateApi) plateApi.start()
  }

  // 总开关关闭时两处都隐藏。窗口内实例只服从窗口范围，桌面实例由显示控制器单独启动；
  // 桌面实例必须保持可见，不能再用窗口实例的 displayScope 条件把自己隐藏。
  var lifecycleOn = null
  function applyEnabled() {
    var on = isPetVisibleOn(petSurface, settings)
    if (on === lifecycleOn) return
    lifecycleOn = on
    if (bubbleApi && bubbleApi.setEnabled) bubbleApi.setEnabled(on)
    if (on) {
      host.style.display = ''
      host.style.opacity = '1'
      window.__dshClosurePet.phase = 'running'
      applyOpacity()
      runtime.setActive(true)
      if (stateApi) stateApi.setActive(true)
      try { resumeAnimation() } catch (err) {}
      try { if (plateApi) plateApi.start() } catch (err) {}
      startClockTimer()
      return
    }
    // 先停事件源与异步通知，再清理画面；切回窗口时重新取状态基线，绝不重放隐藏期间积压的事件。
    runtime.setActive(false)
    if (stateApi) stateApi.setActive(false)
    alerts.clear()
    closePanel()
    hideBubble()
    cancelStartup()
    stopClockTimer()
    window.__dshClosurePet.phase = 'disabled'
    try { stop() } catch (err) {}
    host.style.opacity = '0'
    host.style.display = 'none'
  }

  function stop() {
    player.pause()
    if (plateApi) plateApi.pause()
  }

  function resumeAnimation() {
    player.resume()
    if (plateApi) plateApi.resume()
  }

  // 页面卸载 / 客户端插件销毁时调用：撤掉监听、定时器与 DOM，可重复调用。
  function dispose() {
    try { stop() } catch (err) {}
    if (startupTimer) { clearTimeout(startupTimer); startupTimer = 0 }
    stopClockTimer()
    if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0 }
    alerts.clear()
    pomodoro.dispose()
    try { if (stateApi) stateApi.dispose() } catch (err) {}
    try { if (dragApi) dragApi.dispose() } catch (err) {}
    try { if (bubbleApi) bubbleApi.dispose() } catch (err) {}
    try { if (stickerApi) stickerApi.dispose() } catch (err) {}
    try { if (plateApi) plateApi.dispose() } catch (err) {}
    try { if (panelUi) panelUi.dispose() } catch (err) {}
    try { runtime.dispose() } catch (err) {}
    try { player.dispose() } catch (err) {}
    try { window.removeEventListener('resize', onResize) } catch (err) {}
    try { document.removeEventListener('visibilitychange', onVisibility) } catch (err) {}
    if (host && host.parentNode) host.parentNode.removeChild(host)
    hitMask = null
    window.__dshClosurePet.phase = 'disposed'
  }

  // ————————————————————— 设置面板 —————————————————————
  // 实现在 ui/panel.js；实例在模块末尾（组合阶段）创建，这里先放薄委托。
  var panelUi = null
  function openPanel() { if (panelUi) panelUi.open() }
  function closePanel() { if (panelUi) panelUi.close() }
  function panelIsOpen() { return panelUi ? panelUi.isOpen() : false }
  function insidePanel(target) { return panelUi ? panelUi.contains(target) : false }

  // ————————————————————— 硬件挂牌 —————————————————————
  var plateApi = null
  function applyPlate() { if (plateApi) plateApi.applySettings() }
  function followPlate() { if (plateApi) plateApi.follow() }
  function constrainPetForPlate() {
    if (!pet.pos) return
    var pos = clampPos(pet.pos.x, pet.pos.y)
    if (pos.x === pet.pos.x && pos.y === pet.pos.y) return
    pet.pos = pos
    applyPositionRaw()
  }

  // ————————————————————— 交互：点击 / 拖拽 / 右键 —————————————————————
  // 实现在 input/drag.js；监听在组合阶段注册。
  var dragApi = null

  // ————————————————————— 视口变化 —————————————————————
  var resizeTimer = 0
  function onResize() {
    if (window.__dshClosurePet.phase !== 'running') return
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(function () {
      layout()
      repositionForAnchor()
      if (panelUi) panelUi.reposition()
      // 窗口尺寸变化会改变可用折行宽度/视口上限：立刻重排气泡（固定余额气泡没有轮询定时器，必须在此刷新）。
      if (bubbleApi && bubbleApi.isShown()) refreshBubble()
    }, 200)
  }
  window.addEventListener('resize', onResize)

  function onVisibility() {
    if (window.__dshClosurePet.phase !== 'running') return
    if (document.hidden) {
      if (dragApi) dragApi.cancelDrag() // 切后台时可能收不到 pointerup，先把挡板和拦截器撤掉
      stop()
      setPollInterval(5000) // 后台没必要 1s 拉一次状态
    } else {
      resumeAnimation()
      setPollInterval(1000)
      pollState()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  function resetPosition() {
    pet.pos = defaultPos()
    pet.anchor = { h: 'right', v: 'bottom' }
    host.style.transition = 'left .22s ease, top .22s ease, opacity .35s ease'
    resolveFlip()
    applyPosition()
    savePos()
  }

  // ————————————————————— 音效 —————————————————————
  // 实现在 audio.js（工厂）；解构方法，保持调用点不变。
  var audio = createAudio(function () { return settings })
  var audioEnsure = audio.ensure
  var loadSounds = audio.loadSounds
  var playSound = audio.playSound
  var voice = createVoice(function () { return settings })
  voice.load()

  // ————————————————————— 气泡（像素风）—————————————————————
  // 实现在 ui/bubble.js；实例在组合阶段创建。
  var bubbleApi = null
  function showBubble(eventText, eventMs) { if (bubbleApi) bubbleApi.show(eventText, eventMs) }
  function refreshBubble() { if (bubbleApi) bubbleApi.refresh() }
  function followBubble() { if (bubbleApi) bubbleApi.follow() }
  function hideBubble() { if (bubbleApi) bubbleApi.hide() }
  // 在面板/设置页拖动气泡外观时立即看到效果：没有气泡就弹一个常规气泡，已有则只重排。
  function previewBubble() {
    if (!bubbleApi || !settings.bubble) return
    if (!bubbleApi.isShown()) bubbleApi.show()
    else bubbleApi.refresh()
  }

  // ————————————————————— 谷价贴画（−50% 扫描线）—————————————————————
  // 实现在 ui/sticker.js；实例在组合阶段创建。
  var stickerApi = null
  function showValleySticker() { if (stickerApi) stickerApi.show() }

  // ————————————————————— 时间气泡 —————————————————————
  // 常规气泡显示时间：每 60s 与每次重新弹出都把最新文案推过去。
  var clockTimer = 0
  function syncBubbleClock() {
    if (bubbleApi && bubbleApi.setOffwork) bubbleApi.setOffwork()
  }
  function startClockTimer() {
    if (clockTimer) return
    clockTimer = setInterval(syncBubbleClock, 60000)
  }
  function stopClockTimer() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = 0 }
  }

  // ————————————————————— P4：宿主状态轮询 —————————————————————
  // 实现在 io/state.js；实例在组合阶段创建。
  var stateApi = null
  function applyState(s) { if (stateApi) stateApi.applyState(s) }
  function pollState() { if (stateApi) stateApi.pollState() }
  function startPolling() { if (stateApi) stateApi.startPolling() }
  function setPollInterval(ms) { if (stateApi) stateApi.setPollInterval(ms) }
  function loadHostConfig() { if (stateApi) stateApi.loadHostConfig() }

  // ————————————————————— 开屏时序 —————————————————————
  // 常量（STARTUP_DELAY / STARTUP_GAP）定义在文件顶部的可调参数区。
  //
  // 语义：延迟到点后**强制插播**——不管当下是否在思考/输出、是否有覆盖动画，
  // 都先演一遍开屏（峰谷 → 可选余额），演完再回到原本的工作层/基础层。
  var startupTimer = 0
  var startupPending = null

  function scheduleStartup(peak, low) {
    startupPending = { peak: !!peak, low: !!low }
    clearTimeout(startupTimer)
    startupTimer = setTimeout(runStartup, STARTUP_DELAY)
  }

  function cancelStartup() {
    if (startupTimer) clearTimeout(startupTimer)
    startupTimer = 0
    startupPending = null
  }

  function runStartup() {
    startupTimer = 0
    var p = startupPending
    startupPending = null
    if (!p || !player) return
    // 开屏只是启动时检定峰谷，触发普通 peak_time / valley_time；不是独立事件层。
    runtime.startupDue(p.peak)
  }

  // ————————————————————— 组合：创建 UI 实例 —————————————————————
  // 此时函数声明已提升、var 别名都已赋值，依赖全部就绪。
  const pomodoro = createPomodoro({
    render: view => {
      if (panelUi?.isOpen()) panelUi.updatePomodoro(view)
      plateApi?.updatePomodoro(view)
    },
    alarm: view => alerts.trigger(view),
  })
  // 浮动 UI（气泡 / 挂牌）放进桌宠的挂载容器，和桌宠共享 stacking context；
  // 不要再 append 到 body，否则会越过 DSH 设置页的层级。
  var petOverlayRoot = host.parentNode || document.body
  bubbleApi = createBubble({
    pomodoro,
    plateHeight: side => plateApi?.occupiedHeight(side) || 0,
    getState: function () { return stateApi ? stateApi.getState() : null }, pet: pet, size: size, settings: settings,
    voiceDuration: function (text) { return voice ? voice.duration(text) : 0 },
    offwork: function () { return settings.offwork || '' },
    container: petOverlayRoot,
    active: isPetVisibleOn(petSurface, settings),
  })
  const alerts = createPomodoroAlerts({ settings, ensureAudio: audioEnsure, fire: runtime.fire, bubble: bubbleApi })
  function togglePomodoro() {
    if (!pomodoro.snapshot().active) alerts.clear()
    audioEnsure()
    pomodoro.toggle()
  }
  panelUi = createPanel({
    pomodoro, alerts, togglePomodoro,
    settings: settings, saveSettings: saveSettings, resolveFlip: resolveFlip,
    layout: layout, repositionForAnchor: repositionForAnchor, applyOpacity: applyOpacity,
    hideBubble: hideBubble, refreshBubble: refreshBubble, previewBubble: previewBubble,
    audioEnsure: audioEnsure, loadSounds: loadSounds, playSound: playSound,
    size: size, pet: pet, resetPosition: resetPosition, applyPlate: applyPlate,
    readPlateSample: function () { return plateApi.readSample() },
    getPlateSample: function () { return plateApi.getSample() },
  })
  stickerApi = createSticker({
    getState: function () { return stateApi ? stateApi.getState() : null }, pet: pet, size: size, settings: settings,
  })
  plateApi = createPlate({
    pomodoro,
    togglePomodoro,
    settings: settings, pet: pet, size: size, host: host, container: petOverlayRoot,
    constrainPet: constrainPetForPlate,
    onSample: function (sample) { panelUi.updatePlateMetrics(sample) },
  })
  stateApi = createState({
    runtime: runtime,
    active: isPetVisibleOn(petSurface, settings),
    refreshBubble: refreshBubble, playSound: playSound,
    showApproval: bubbleApi.approval, getPendingInteractions: getPendingInteractions,
    scheduleStartup: scheduleStartup,
    settings: settings, saveSettings: saveSettings,
    layout: layout, repositionForAnchor: repositionForAnchor,
    resolveFlip: resolveFlip, applyOpacity: applyOpacity,
    applyPlate: applyPlate,
    applyEnabled: applyEnabled,
    isBubbleShown: function () { return !!(bubbleApi && bubbleApi.isShown()) },
    // 两处都跟随宿主的同一份配置；切换显示位置后不必重新调整。
    watchHostConfig: true,
    syncSettingsUi: function () { if (panelUi && panelUi.syncFromSettings) panelUi.syncFromSettings() },
  })
  dragApi = createDrag({
    hitTest: hitTest, pet: pet, host: host, clampPos: clampPos, applyPosition: applyPosition,
    settle: settle, refreshBubble: refreshBubble, followBubble: followBubble, playSegment: function () { runtime.click() },
    showBubble: showBubble, showValleySticker: showValleySticker,
    openPanel: openPanel, closePanel: closePanel, panelIsOpen: panelIsOpen, insidePanel: insidePanel,
    backPanel: () => panelUi.back(),
  })

  function boot() {
    try {
      layout()
      hitMask = buildHitMask()
      placeFromStorage()
      applyOpacity()
      runtime.setConditions({ low: false, work: 'idle' })
      start()
      applyEnabled()
      loadHostConfig()
      loadDialogueConfig()
      loadSounds()
      pomodoro.tick()
      log('启动完成', ANIMATION_NAMES.length, 'animations · size', settings.size, '· mirror', settings.mirror)

      window.__dshClosurePet = {
        phase: isPetVisibleOn(petSurface, settings) ? 'running' : 'disabled',
        animations: ANIMATION_NAMES,
        play: function (name, loop) {
          runtime.fire(name)
        },
        segments: function () { return [] },
        openPanel: openPanel,
        closePanel: closePanel,
        get settings() {
          return {
            enabled: settings.enabled !== false,
            displayScope: settings.displayScope === 'desktop' ? 'desktop' : 'window',
            mirror: settings.mirror, size: settings.size, bubble: settings.bubble,
            bubbleFontSize: settings.bubbleFontSize, bubbleTiers: settings.bubbleTiers,
            turnEndMessage: settings.turnEndMessage,
            approvalPrompt: settings.approvalPrompt,
            rechargePinChance: settings.rechargePinChance, rechargePinPrompt: settings.rechargePinPrompt,
            snapStrength: settings.snapStrength, opacity: settings.opacity,
            sound: settings.sound, volume: settings.volume, lowThreshold: settings.lowThreshold,
            idleChatterMinutes: settings.idleChatterMinutes, idleChatterChance: settings.idleChatterChance,
            plate: settings.plate, platePosition: settings.platePosition, platePositionLocked: settings.platePositionLocked,
            plateMetrics: settings.plateMetrics.slice(),
            schedulePlate: settings.schedulePlate, pomodoroPlate: settings.pomodoroPlate,
            offwork: settings.offwork || '17:30',
            workSchedule: normalizeSchedule(settings.workSchedule),
            bubbleClock: settings.bubbleClock !== false,
            dialogues: settings.dialogues || {},
          }
        },
        setSettings: function (patch, persist) {
          if (patch) {
            // 单桌宠总开关 + 唯一显示范围。旧 desktopWindow 不再镜像或参与显示控制。
            if (typeof patch.enabled === 'boolean') settings.enabled = patch.enabled
            if (patch.displayScope === 'window' || patch.displayScope === 'desktop') settings.displayScope = patch.displayScope
            if (patch.mirror) settings.mirror = patch.mirror
            if (patch.size) settings.size = Number(patch.size)
            if (typeof patch.bubble === 'boolean') settings.bubble = patch.bubble
            if (patch.bubbleFontSize !== undefined) settings.bubbleFontSize = normalizeBubbleFontSize(patch.bubbleFontSize, settings.bubbleFontSize)
            if (typeof patch.bubbleTiers === 'boolean') settings.bubbleTiers = patch.bubbleTiers
            if (typeof patch.turnEndMessage === 'string') settings.turnEndMessage = normalizeTurnEndMessage(patch.turnEndMessage)
            if (typeof patch.approvalPrompt === 'string') settings.approvalPrompt = normalizeApprovalPrompt(patch.approvalPrompt)
            if (patch.rechargePinChance !== undefined) {
              var pinChance = Number(patch.rechargePinChance)
              if (isFinite(pinChance)) settings.rechargePinChance = Math.min(1, Math.max(0, pinChance))
            }
            if (typeof patch.rechargePinPrompt === 'string') {
              settings.rechargePinPrompt = normalizeRechargePinPrompt(patch.rechargePinPrompt).slice(0, RECHARGE_PIN_PROMPT_MAX)
            }
            if (patch.snapStrength !== undefined) {
              var ss = Number(patch.snapStrength)
              settings.snapStrength = isFinite(ss) ? Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, ss)) : SNAP_STRENGTH_MAX
            }
            if (patch.opacity) settings.opacity = Number(patch.opacity)
            if (typeof patch.sound === 'boolean') settings.sound = patch.sound
            if (patch.volume !== undefined) settings.volume = Number(patch.volume)
            if (typeof patch.voice === 'boolean') settings.voice = patch.voice
            if (patch.voiceLang === 'zh' || patch.voiceLang === 'ja') settings.voiceLang = patch.voiceLang
            if (patch.voiceVolume !== undefined) settings.voiceVolume = Math.min(1, Math.max(0, Number(patch.voiceVolume)))
            if (patch.lowThreshold !== undefined) settings.lowThreshold = Math.max(0, Number(patch.lowThreshold))
            if (patch.idleChatterMinutes !== undefined) settings.idleChatterMinutes = Math.max(0, Number(patch.idleChatterMinutes))
            if (patch.idleChatterChance !== undefined) settings.idleChatterChance = Math.min(1, Math.max(0, Number(patch.idleChatterChance)))
            if (typeof patch.plate === 'boolean') settings.plate = patch.plate
            if (typeof patch.schedulePlate === 'boolean') settings.schedulePlate = patch.schedulePlate
            if (typeof patch.pomodoroPlate === 'boolean') settings.pomodoroPlate = patch.pomodoroPlate
            if (patch.platePosition === 'top' || patch.platePosition === 'bottom') settings.platePosition = patch.platePosition
            if (typeof patch.platePositionLocked === 'boolean') settings.platePositionLocked = patch.platePositionLocked
            if (Array.isArray(patch.plateMetrics)) settings.plateMetrics = normalizePlateMetrics(patch.plateMetrics)
            if (typeof patch.offwork === 'string') settings.offwork = patch.offwork
            if (patch.workSchedule) settings.workSchedule = normalizeSchedule(patch.workSchedule, settings.workSchedule)
            if (typeof patch.bubbleClock === 'boolean') settings.bubbleClock = patch.bubbleClock
            if (patch.idleChatterMinutes !== undefined || patch.idleChatterChance !== undefined) {
              runtime.setIdleChatterConfig(settings.idleChatterMinutes, settings.idleChatterChance)
            }
            if (patch.dialogues && typeof patch.dialogues === 'object') settings.dialogues = patch.dialogues
          }
          // 设置页传 persist=false：由它直接、按顺序 PUT 增量字段；这里不排整包延迟推送。
          saveSettings(persist !== false, persist === false); layout(); repositionForAnchor(); resolveFlip(); applyOpacity(); applyEnabled()
          if (bubbleApi && bubbleApi.isShown()) refreshBubble()
          if (!settings.bubble) hideBubble()
          applyPlate()
        },
        resetPosition: resetPosition,
        hitTest: hitTest,
        applyState: applyState, // 调试用：手动灌一份 /state 数据
        showBubble: showBubble,
        previewBubble: previewBubble,
        showValleySticker: showValleySticker,
        hideBubble: hideBubble,
        pinRecharge: function (prompt) { return bubbleApi ? bubbleApi.pinRecharge(prompt) : false },
        pinTurnComplete: function (text) { return bubbleApi ? bubbleApi.pinTurnComplete(text) : false },
        // 设置页的「预览充值余额气泡」入口：不必等待随机命中即可查看自定义提示语与当前余额。
        previewRechargePin: function () {
          return bubbleApi ? bubbleApi.pinRecharge(settings.rechargePinPrompt === undefined ? undefined : settings.rechargePinPrompt) : false
        },
        get layers() { return runtime.layers },
        get sounds() { return audio.getState() },
        get voice() { return voice.getState() },
        playSound: playSound,
        runStartup: runStartup,
        cancelStartup: cancelStartup,
        get startup() { return { pending: !!startupPending, delay: STARTUP_DELAY } },
        get trackTime() { return player.currentTime() },
        get animation() { return player.current() },
        get segmentInfo() { return null },
        get position() { return pet.pos && { x: pet.pos.x, y: pet.pos.y, flipped: pet.flipped } },
        get debug() {
          return {
            mode: 'video',
            dpr: Math.min(window.devicePixelRatio || 1, 2),
            cssW: host.offsetWidth, cssH: host.offsetHeight,
            current: player.current(),
            paused: player.isPaused(),
            hitMask: { w: HIT_MASK_W, h: HIT_MASK_H, ready: !!hitMask, grow: HIT_GROW, forms: HIT_FORMS.length },
            settings: { mirror: settings.mirror, size: settings.size },
            clips: Object.keys(CLIPS).length,
            plate: plateApi ? plateApi.debug() : null,
          }
        },
        dispose: dispose,
        resume: function () { resumeAnimation() },
        get lastState() { return stateApi ? stateApi.getState() : null },
      }
    } catch (err) {
      fail('桌宠加载失败：' + String((err && err.message) || err))
    }
  }
  boot()
  return dispose

  // 调试用：按事件名触发
  function playSegment2(name) {
    runtime.fire(name)
  }
}
