(() => {
  // assets/src/shared/work-schedule.js
  var OFFWORK_DEFAULT = "17:30";
  var OFFWORK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  var WEEKDAYS = ["\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D", "\u5468\u65E5"];
  var PERIODS = ["\u4E0A\u5348", "\u4E0B\u5348", "\u665A\u4E0A"];
  function weekday(date) {
    return (date.getDay() + 6) % 7;
  }
  function minutes(time) {
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  }
  function initialSchedule(offwork) {
    const end = OFFWORK_RE.test(offwork) && offwork > "14:00" ? offwork : OFFWORK_DEFAULT;
    return {
      enabled: false,
      days: WEEKDAYS.map((_, i) => [
        { enabled: i < 5, start: "09:00", end: "12:00" },
        { enabled: i < 5, start: "14:00", end },
        { enabled: false, start: "19:00", end: "21:00" }
      ])
    };
  }
  function dayError(day) {
    let previous = "";
    for (const [i, slot] of day.entries()) {
      if (!slot.enabled) continue;
      if (!OFFWORK_RE.test(slot.start) || !OFFWORK_RE.test(slot.end)) return "\u8BF7\u8865\u5168" + PERIODS[i] + "\u7684\u8D77\u6B62\u65F6\u95F4";
      if (slot.start >= slot.end) return PERIODS[i] + "\u7684\u7ED3\u675F\u65F6\u95F4\u987B\u665A\u4E8E\u5F00\u59CB\u65F6\u95F4\uFF0C\u6682\u4E0D\u652F\u6301\u8DE8\u5929";
      if (slot.start < previous) return PERIODS[i] + "\u7684\u5F00\u59CB\u65F6\u95F4\u4E0D\u80FD\u65E9\u4E8E\u4E0A\u4E00\u6BB5\u7684\u7ED3\u675F\u65F6\u95F4";
      previous = slot.end;
    }
    return "";
  }
  function normalizeSchedule(raw, base2 = null) {
    if (typeof raw?.enabled !== "boolean" || !Array.isArray(raw.days) || raw.days.length !== 7) return base2;
    const days = [];
    for (const day of raw.days) {
      if (!Array.isArray(day) || day.length !== 3) return base2;
      const slots = [];
      for (const slot of day) {
        if (typeof slot?.enabled !== "boolean" || typeof slot.start !== "string" || typeof slot.end !== "string" || !OFFWORK_RE.test(slot.start) || !OFFWORK_RE.test(slot.end)) return base2;
        slots.push({ enabled: slot.enabled, start: slot.start, end: slot.end });
      }
      if (dayError(slots)) return base2;
      days.push(slots);
    }
    return { enabled: raw.enabled, days };
  }
  function endLabel(day, index) {
    if (!day.slice(index + 1).some((slot) => slot.enabled)) return "\u4E0B\u73ED";
    return index === 0 ? "\u5348\u4F11" : "\u665A\u4F11";
  }

  // assets/src/shared/protocol.js
  var URL_PREFIX = "/dsh-closure";
  var STATE_PATH = URL_PREFIX + "/state";
  var CONFIG_PATH = URL_PREFIX + "/config";
  var HARDWARE_PATH = URL_PREFIX + "/hardware";
  var SIZE_MIN = 0.6;
  var SIZE_MAX = 2;
  var OPACITY_MIN = 0.3;
  var BUBBLE_SCALE_MIN = 50;
  var BUBBLE_SCALE_MAX = 200;
  var BUBBLE_SCALE_BASE = 100;
  var SNAP_STRENGTH_MIN = 0;
  var SNAP_STRENGTH_MAX = 200;
  var PLATE_METRIC_GROUPS = [
    { label: "CPU", metrics: [
      ["cpuUsage", "\u603B\u5360\u7528"],
      ["cpuBusiest", "\u6700\u5FD9\u903B\u8F91\u6838\u5360\u7528"],
      ["cpuClock", "\u9891\u7387\uFF08\u7CFB\u7EDF\u62A5\u544A\uFF09"],
      ["cpuThreads", "\u903B\u8F91\u5904\u7406\u5668\u6570"],
      ["cpuModel", "\u578B\u53F7"]
    ] },
    { label: "\u5185\u5B58", metrics: [
      ["ramPercent", "\u5360\u7528\u7387"],
      ["ramUsed", "\u5DF2\u7528 / \u603B\u91CF"],
      ["ramAvailable", "\u53EF\u7528\u5BB9\u91CF"],
      ["ramTotal", "\u603B\u5BB9\u91CF"]
    ] },
    { label: "GPU", metrics: [
      ["gpuUsage", "\u6838\u5FC3\u5360\u7528"],
      ["gpuVramPercent", "\u663E\u5B58\u5360\u7528\u7387"],
      ["gpuVram", "\u5DF2\u7528 / \u603B\u663E\u5B58"],
      ["gpuTemp", "\u6E29\u5EA6"],
      ["gpuClock", "\u6838\u5FC3\u9891\u7387"],
      ["gpuMemClock", "\u663E\u5B58\u9891\u7387"],
      ["gpuMemActivity", "\u663E\u5B58\u8BFB\u5199\u6D3B\u8DC3\u5EA6"],
      ["gpuPower", "\u529F\u8017"],
      ["gpuPowerLimit", "\u529F\u8017\u4E0A\u9650"],
      ["gpuFan", "\u98CE\u6247\u8F6C\u901F\u767E\u5206\u6BD4"],
      ["gpuState", "\u6027\u80FD\u72B6\u6001"],
      ["gpuModel", "\u578B\u53F7"]
    ] }
  ];
  var PLATE_METRIC_IDS = PLATE_METRIC_GROUPS.flatMap(({ metrics }) => metrics.map(([id]) => id));
  var DEFAULT_PLATE_METRICS = Object.freeze(["cpuUsage", "ramPercent", "gpuUsage"]);
  function normalizePlateMetrics(metrics) {
    if (!Array.isArray(metrics)) return DEFAULT_PLATE_METRICS;
    return PLATE_METRIC_IDS.filter((id) => metrics.includes(id));
  }
  var LOW_THRESHOLD_DEFAULT = 10;
  var IDLE_CHATTER_MINUTES_DEFAULT = 10;
  var IDLE_CHATTER_CHANCE_DEFAULT = 0.5;
  var DIALOGUE_KEYS = [
    "idle",
    "sadIdle",
    "thinkIdle",
    "lowBalance",
    "credited",
    "peakTime",
    "valleyTime",
    "turnInterrupted",
    "error",
    "toolSuccess",
    "turnEnd",
    "interact",
    "interactIdle",
    "interactSadIdle",
    "interactThinkIdle"
  ];
  function normalizeDialogues(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const key of DIALOGUE_KEYS) {
      const list = raw[key];
      if (!Array.isArray(list)) continue;
      const rows = list.map((item) => String(item == null ? "" : item).trim()).filter(Boolean).slice(0, 40).map((item) => item.slice(0, 200));
      if (rows.length) out[key] = rows;
    }
    return out;
  }
  var SETTINGS_DEFAULTS = Object.freeze({
    enabled: true,
    desktopWindow: false,
    mirror: "auto",
    size: 1,
    bubble: true,
    // 气泡缩放：100% 为基准；50%–200%
    bubbleScale: BUBBLE_SCALE_BASE,
    // 分级排版：金额大、辅助信息小的多字号排版（关掉后统一字号）
    bubbleTiers: true,
    // 边缘吸附强度：200% = 旧行为（屏幕外侧 1/4），0% = 不吸附
    snapStrength: SNAP_STRENGTH_MAX,
    opacity: 1,
    sound: true,
    volume: 0.7,
    voice: false,
    voiceLang: "zh",
    voiceVolume: 0.7,
    lowThreshold: LOW_THRESHOLD_DEFAULT,
    idleChatterMinutes: IDLE_CHATTER_MINUTES_DEFAULT,
    idleChatterChance: IDLE_CHATTER_CHANCE_DEFAULT,
    // 硬件状态挂牌：默认关闭；位置默认在桌宠下方。
    plate: false,
    schedulePlate: true,
    pomodoroPlate: true,
    platePosition: "bottom",
    platePositionLocked: false,
    plateMetrics: DEFAULT_PLATE_METRICS,
    // 常规气泡：时间/日期/距下班倒计时 + 一句台词；关掉后退回余额账单
    bubbleClock: true,
    // 下班时间 'HH:MM'，用来算倒计时
    offwork: OFFWORK_DEFAULT,
    workSchedule: null,
    dialogues: {}
  });
  function normalizeSettings(raw, base2) {
    const out = { ...base2 || SETTINGS_DEFAULTS };
    if (!raw || typeof raw !== "object") return out;
    if (raw.mirror === "auto" || raw.mirror === "always" || raw.mirror === "never") out.mirror = raw.mirror;
    const size = Number(raw.size);
    if (Number.isFinite(size)) out.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, size));
    if (typeof raw.bubble === "boolean") out.bubble = raw.bubble;
    if (typeof raw.enabled === "boolean") out.enabled = raw.enabled;
    if (typeof raw.desktopWindow === "boolean") out.desktopWindow = raw.desktopWindow;
    const bubbleScale = Number(raw.bubbleScale);
    if (Number.isFinite(bubbleScale)) {
      out.bubbleScale = Math.min(BUBBLE_SCALE_MAX, Math.max(BUBBLE_SCALE_MIN, bubbleScale));
    }
    if (typeof raw.bubbleTiers === "boolean") out.bubbleTiers = raw.bubbleTiers;
    const snapStrength = Number(raw.snapStrength);
    if (Number.isFinite(snapStrength)) {
      out.snapStrength = Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, snapStrength));
    }
    const opacity = Number(raw.opacity);
    if (Number.isFinite(opacity)) out.opacity = Math.min(1, Math.max(OPACITY_MIN, opacity));
    if (typeof raw.sound === "boolean") out.sound = raw.sound;
    const volume = Number(raw.volume);
    if (Number.isFinite(volume)) out.volume = Math.min(1, Math.max(0, volume));
    if (typeof raw.voice === "boolean") out.voice = raw.voice;
    if (raw.voiceLang === "zh" || raw.voiceLang === "ja") out.voiceLang = raw.voiceLang;
    const voiceVolume = Number(raw.voiceVolume);
    if (Number.isFinite(voiceVolume)) out.voiceVolume = Math.min(1, Math.max(0, voiceVolume));
    const lowThreshold = Number(raw.lowThreshold);
    if (Number.isFinite(lowThreshold)) out.lowThreshold = Math.min(1e6, Math.max(0, lowThreshold));
    const idleChatterMinutes = Number(raw.idleChatterMinutes);
    if (Number.isFinite(idleChatterMinutes)) out.idleChatterMinutes = Math.min(1440, Math.max(0, idleChatterMinutes));
    const idleChatterChance = Number(raw.idleChatterChance);
    if (Number.isFinite(idleChatterChance)) out.idleChatterChance = Math.min(1, Math.max(0, idleChatterChance));
    if (typeof raw.plate === "boolean") out.plate = raw.plate;
    if (typeof raw.schedulePlate === "boolean") out.schedulePlate = raw.schedulePlate;
    if (typeof raw.pomodoroPlate === "boolean") out.pomodoroPlate = raw.pomodoroPlate;
    if (raw.platePosition === "top" || raw.platePosition === "bottom") out.platePosition = raw.platePosition;
    if (typeof raw.platePositionLocked === "boolean") out.platePositionLocked = raw.platePositionLocked;
    if (Array.isArray(raw.plateMetrics)) out.plateMetrics = normalizePlateMetrics(raw.plateMetrics);
    if (typeof raw.bubbleClock === "boolean") out.bubbleClock = raw.bubbleClock;
    if (raw.offwork !== void 0 && OFFWORK_RE.test(String(raw.offwork))) out.offwork = String(raw.offwork);
    if (raw.workSchedule !== void 0) out.workSchedule = normalizeSchedule(raw.workSchedule, out.workSchedule);
    if (raw.dialogues && typeof raw.dialogues === "object") {
      out.dialogues = { ...normalizeDialogues(out.dialogues), ...normalizeDialogues(raw.dialogues) };
    }
    return out;
  }

  // assets/src/core/env.js
  var PREFIX = "/dsh-closure";
  var CANVAS_W = 300;
  var FRAME = { x: -229.1, y: -10.6, w: 443.6, h: 373.4 };
  var MARGIN = 12;
  var POS_KEY = "dshcl-pos";
  var SETTINGS_KEY = "dshcl-settings";
  var DRAG_THRESHOLD_SQ = 9;
  function numOverride(key, fallback) {
    var raw;
    try {
      raw = localStorage.getItem(key);
    } catch (e) {
      return fallback;
    }
    if (raw === null || raw === "") return fallback;
    var v = Number(raw);
    return isFinite(v) && v >= 0 ? v : fallback;
  }
  var STARTUP_DELAY = numOverride("dshcl-startup-delay", 5e3);
  var STARTUP_GAP = numOverride("dshcl-startup-gap", 2e3);
  var log = function() {
    try {
      console.info.apply(console, ["[closure-pet]"].concat([].slice.call(arguments)));
    } catch (e) {
    }
  };
  var warn = function() {
    try {
      console.warn.apply(console, ["[closure-pet]"].concat([].slice.call(arguments)));
    } catch (e) {
    }
  };

  // assets/src/core/settings.js
  var settings = { ...SETTINGS_DEFAULTS };
  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      var v = JSON.parse(raw);
      if (!v || typeof v !== "object") return;
      Object.assign(settings, normalizeSettings(v, settings));
    } catch (err) {
    }
  }
  var saveTimer = 0;
  function saveSettings(immediate) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        enabled: settings.enabled !== false,
        mirror: settings.mirror,
        size: settings.size,
        bubble: settings.bubble,
        bubbleScale: settings.bubbleScale,
        bubbleTiers: settings.bubbleTiers,
        snapStrength: settings.snapStrength,
        opacity: settings.opacity,
        sound: settings.sound,
        volume: settings.volume,
        voice: settings.voice,
        voiceLang: settings.voiceLang,
        voiceVolume: settings.voiceVolume,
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
        offwork: settings.offwork || "17:30",
        workSchedule: settings.workSchedule,
        dialogues: settings.dialogues || {}
      }));
    } catch (err) {
    }
    clearTimeout(saveTimer);
    var push = function() {
      try {
        var payload = {
          enabled: settings.enabled !== false,
          mirror: settings.mirror,
          size: settings.size,
          bubble: settings.bubble,
          bubbleScale: settings.bubbleScale,
          bubbleTiers: settings.bubbleTiers,
          snapStrength: settings.snapStrength,
          opacity: settings.opacity,
          sound: settings.sound,
          volume: settings.volume,
          voice: settings.voice,
          voiceLang: settings.voiceLang,
          voiceVolume: settings.voiceVolume
        };
        if (settings.hostLoaded) {
          payload.lowThreshold = settings.lowThreshold;
          payload.idleChatterMinutes = settings.idleChatterMinutes;
          payload.idleChatterChance = settings.idleChatterChance;
          payload.plate = settings.plate;
          payload.schedulePlate = settings.schedulePlate;
          payload.pomodoroPlate = settings.pomodoroPlate;
          payload.platePosition = settings.platePosition;
          payload.platePositionLocked = settings.platePositionLocked;
          payload.plateMetrics = settings.plateMetrics;
          payload.bubbleClock = settings.bubbleClock !== false;
          payload.offwork = settings.offwork || "17:30";
          payload.dialogues = settings.dialogues || {};
        }
        fetch(PREFIX + "/config", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: payload })
        }).catch(function() {
        });
      } catch (err) {
      }
    };
    if (immediate) push();
    else saveTimer = setTimeout(push, 400);
  }
  loadSettings();

  // assets/src/core/pomodoro-alerts.js
  var KEY = "dshcl-pomodoro-alerts-v1";
  function alertOptions(raw, settings2) {
    const defaults = {
      motion: true,
      bubble: settings2.bubble !== false,
      confirm: false,
      bell: settings2.sound !== false,
      volume: settings2.volume ?? 0.7,
      repeats: 1,
      notify: false,
      speech: false
    };
    for (const key of Object.keys(defaults)) {
      const value = raw?.[key];
      if (typeof defaults[key] === "boolean" && typeof value === "boolean") defaults[key] = value;
    }
    if (Number.isFinite(raw?.volume) && raw.volume >= 0 && raw.volume <= 1) defaults.volume = raw.volume;
    if ([1, 2, 3].includes(raw?.repeats)) defaults.repeats = raw.repeats;
    return defaults;
  }
  function alertCopy(view) {
    const rest = view.phase !== "focus";
    return {
      event: rest ? "focus-complete" : "break-complete",
      title: rest ? "\u4E13\u6CE8\u5B8C\u6210" : "\u4F11\u606F\u7ED3\u675F",
      body: rest ? "\u535A\u58EB\uFF0C" + view.label + " " + view.durations[view.phase] + " \u5206\u949F\u5427\uFF01" : "\u535A\u58EB\uFF0C\u51C6\u5907\u597D\u4E0B\u4E00\u8F6E\u4E86\u5417\uFF1F",
      speech: rest ? "\u535A\u58EB\uFF0C\u8BE5\u4F11\u606F\u4E00\u4E0B\u5566\uFF01" : "\u535A\u58EB\uFF0C\u4F11\u606F\u7ED3\u675F\u5566\uFF01"
    };
  }
  function chime(ctx, volume, repeats) {
    if (!ctx || volume <= 0) return () => {
    };
    const notes = [];
    for (let n = 0; n < repeats; n++) {
      for (const [i, frequency] of [659.25, 830.61, 987.77].entries()) {
        const time = ctx.currentTime + n * 1.6 + i * 0.16;
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(volume * 0.18, time + 0.015);
        gain.gain.exponentialRampToValueAtTime(1e-4, time + 0.75);
        tone.connect(gain);
        gain.connect(ctx.destination);
        tone.start(time);
        tone.stop(time + 0.76);
        notes.push(tone);
      }
    }
    return () => {
      for (const tone of notes) {
        try {
          tone.stop();
        } catch {
        }
      }
    };
  }
  function createPomodoroAlerts({ settings: settings2, ensureAudio, fire, bubble, env = window }) {
    let stored = {};
    try {
      stored = JSON.parse(env.localStorage.getItem(KEY)) || {};
    } catch {
    }
    if (typeof stored !== "object" || Array.isArray(stored)) stored = {};
    const options = () => alertOptions(stored, settings2);
    const desktop = env.__petDesktop;
    const web = env.Notification;
    const synth = env.speechSynthesis;
    function chineseVoice() {
      try {
        return synth?.getVoices().find((v) => v.localService && /^(zh([-_]CN|[-_]Hans|$)|cmn)/i.test(v.lang));
      } catch {
      }
    }
    let stopSound;
    let toast;
    let utterance;
    function quiet() {
      stopSound?.();
      stopSound = null;
      if (utterance && synth.speaking && !synth.pending) synth.cancel();
      utterance = null;
      toast?.close();
      toast = null;
    }
    function clear() {
      quiet();
      bubble.dismissAlarm();
    }
    function set(key, value) {
      const next = alertOptions({ ...stored, [key]: value }, settings2);
      if (!Object.hasOwn(next, key)) return;
      stored[key] = next[key];
      try {
        env.localStorage.setItem(KEY, JSON.stringify(stored));
      } catch {
      }
      if (value === false && (key === "bubble" || key === "confirm")) bubble.dismissAlarm();
      if (value === false && key === "bell") stopSound?.();
      if (value === false && key === "notify") toast?.close();
    }
    function permission() {
      if (desktop?.notifyPomodoro) return "granted";
      return web?.permission || "unsupported";
    }
    function activeCount() {
      const prefs = options();
      return [
        prefs.motion,
        prefs.bubble,
        prefs.bell && prefs.volume > 0,
        prefs.speech && chineseVoice() && settings2.voiceVolume !== 0,
        prefs.notify && permission() === "granted"
      ].filter(Boolean).length;
    }
    async function enableNotifications() {
      if (permission() === "default") {
        try {
          await web.requestPermission();
        } catch {
        }
      }
      set("notify", permission() === "granted");
      return options().notify;
    }
    function trigger(view) {
      if (settings2.enabled === false) return;
      clear();
      const prefs = options();
      const copy = alertCopy(view);
      if (prefs.bubble) bubble.alarm(copy, prefs.confirm, quiet);
      if (prefs.motion) fire(copy.event);
      if (prefs.bell) {
        try {
          stopSound = chime(ensureAudio(), prefs.volume, prefs.repeats);
        } catch {
        }
      }
      if (prefs.speech) {
        try {
          const voice = chineseVoice();
          if (voice && !synth.speaking && !synth.pending) {
            const line = new env.SpeechSynthesisUtterance(copy.speech);
            line.voice = voice;
            line.lang = voice.lang;
            line.volume = settings2.voiceVolume ?? 0.7;
            line.onend = line.onerror = () => {
              if (utterance === line) utterance = null;
            };
            utterance = line;
            synth.speak(line);
          }
        } catch {
        }
      }
      if (prefs.notify && permission() === "granted") {
        try {
          if (desktop?.notifyPomodoro) desktop.notifyPomodoro(copy.event, view.durations[view.phase]);
          else toast = new web("\u756A\u8304\u949F \xB7 " + copy.title, { body: copy.body, silent: true, tag: "dshcl-pomodoro" });
        } catch {
        }
      }
    }
    return { options, set, trigger, clear, permission, enableNotifications, chineseVoice, activeCount };
  }

  // assets/src/core/pomodoro.js
  var KEY2 = "dshcl-pomodoro-v1";
  var DEFAULTS = { focus: 25, short: 5, long: 15 };
  var PHASES = { focus: "\u4E13\u6CE8", short: "\u77ED\u4F11", long: "\u957F\u4F11" };
  function dayKey(ms) {
    return new Date(ms).toDateString();
  }
  function restore(raw) {
    const durations = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) {
      const n = raw?.durations?.[key];
      if (Number.isInteger(n) && n >= 1 && n <= 120) durations[key] = n;
    }
    const phase = Object.hasOwn(PHASES, raw?.phase) ? raw.phase : "focus";
    const length = durations[phase] * 6e4;
    const until2 = Number.isSafeInteger(raw?.until) && raw.until > 0 ? raw.until : 0;
    const paused = Number.isInteger(raw?.paused) && raw.paused > 0 && raw.paused <= length ? raw.paused : 0;
    return {
      durations,
      phase,
      until: until2,
      paused: until2 ? 0 : paused,
      completed: Number.isSafeInteger(raw?.completed) && raw.completed >= 0 ? raw.completed : 0,
      day: typeof raw?.day === "string" ? raw.day : ""
    };
  }
  function createPomodoro({ alarm, render, now = Date.now }) {
    let raw;
    try {
      raw = JSON.parse(localStorage.getItem(KEY2));
    } catch {
    }
    const state = restore(raw);
    let timer = 0;
    function snapshot() {
      const time = now();
      const duration2 = state.durations[state.phase] * 6e4;
      const left = state.until ? Math.max(0, state.until - time) : state.paused || duration2;
      const seconds = Math.ceil(left / 1e3);
      const text = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
      const active2 = !!(state.until || state.paused);
      const label = PHASES[state.phase] + (state.paused ? "\u6682\u505C" : "");
      return {
        phase: state.phase,
        text,
        label,
        active: active2,
        running: !!state.until,
        durations: { ...state.durations },
        progress: Math.max(0, 1 - left / duration2),
        today: state.day === dayKey(time) ? state.completed : 0
      };
    }
    function save() {
      try {
        localStorage.setItem(KEY2, JSON.stringify(state));
      } catch {
      }
    }
    function stopTicker() {
      clearInterval(timer);
      timer = 0;
    }
    function tick() {
      const time = now();
      let due = false;
      if (state.until && time >= state.until) {
        if (state.phase === "focus") {
          const day = dayKey(state.until);
          state.completed = state.day === day ? state.completed + 1 : 1;
          state.day = day;
          state.phase = state.completed % 4 ? "short" : "long";
          const minutes2 = state.durations[state.phase];
          state.until += minutes2 * 6e4;
          due = true;
        }
        if (time >= state.until) {
          state.phase = "focus";
          due = time - state.until < 6e4;
          state.until = 0;
        }
        save();
      }
      if (state.until && !timer) timer = setInterval(tick, 1e3);
      if (!state.until && timer) stopTicker();
      const view = snapshot();
      render(view);
      if (due) alarm(view);
    }
    function toggle() {
      const time = now();
      if (state.until && time >= state.until) return tick();
      if (state.until) {
        state.paused = state.until - time;
        state.until = 0;
      } else {
        state.until = time + (state.paused || state.durations[state.phase] * 6e4);
        state.paused = 0;
      }
      save();
      tick();
    }
    function reset() {
      state.phase = "focus";
      state.until = state.paused = 0;
      save();
      tick();
    }
    function configure(key, minutes2) {
      if (state.until || state.paused || !Object.hasOwn(DEFAULTS, key)) return;
      if (!Number.isInteger(minutes2) || minutes2 < 1 || minutes2 > 120) return;
      state.durations[key] = minutes2;
      save();
      tick();
    }
    return { snapshot, tick, toggle, reset, configure, dispose: stopTicker };
  }

  // assets/src/render/hit-test.js
  var HIT_MASK_W = 128;
  var HIT_MASK_H = 108;
  var HIT_GROW = 6;
  var HIT_FORMS = [
    ["e", 13, 265, 78, 48],
    // 头 / 头发
    ["e", -74.5, 232, 32, 23],
    // 左双马尾
    ["e", 60, 264, 30, 42],
    // 右双马尾
    ["e", -80, 123.5, 46, 50],
    // 左袖
    ["e", 70, 143, 46.5, 74],
    // 右袖
    ["r", -98, 71.5, 94, 318, 34],
    // 躯干
    ["r", -53.5, 9.5, 46, 96, 19],
    // 腿
    ["c", -38, 24, 15, 19.5, 30],
    // 鞋
    ["e", -158, 222, 71, 74],
    // 左小飞机（含蝙蝠）
    ["e", 141, 246, 67, 76],
    // 右小飞机（含蝙蝠）
    ["e", 93, 40, 87, 48]
    // 右下角游戏卡
  ];
  function hitFormIn(form, x, y) {
    var g = HIT_GROW;
    if (form[0] === "e") {
      var ex = (x - form[1]) / (form[3] + g);
      var ey = (y - form[2]) / (form[4] + g);
      return ex * ex + ey * ey <= 1;
    }
    if (form[0] === "r") {
      var x0 = form[1] - g;
      var y0 = form[2] - g;
      var x1 = form[3] + g;
      var y1 = form[4] + g;
      var rr = form[5] + g;
      var cx = Math.min(Math.max(x, x0 + rr), x1 - rr);
      var cy = Math.min(Math.max(y, y0 + rr), y1 - rr);
      var dx = x - cx;
      var dy = y - cy;
      return dx * dx + dy * dy <= rr * rr;
    }
    var ax = form[1], ay = form[2], bx = form[3], by = form[4];
    var rad = form[5] + g;
    var vx = bx - ax, vy = by - ay;
    var len2 = vx * vx + vy * vy;
    var t = len2 > 0 ? ((x - ax) * vx + (y - ay) * vy) / len2 : 0;
    t = Math.min(Math.max(t, 0), 1);
    var px = ax + t * vx, py = ay + t * vy;
    var ddx = x - px, ddy = y - py;
    return ddx * ddx + ddy * ddy <= rad * rad;
  }
  function buildHitMask() {
    var m = new Uint8Array(HIT_MASK_W * HIT_MASK_H);
    for (var my = 0; my < HIT_MASK_H; my++) {
      var wy = FRAME.y + FRAME.h - (my + 0.5) / HIT_MASK_H * FRAME.h;
      for (var mx = 0; mx < HIT_MASK_W; mx++) {
        var wx = FRAME.x + (mx + 0.5) / HIT_MASK_W * FRAME.w;
        for (var k = 0; k < HIT_FORMS.length; k++) {
          if (hitFormIn(HIT_FORMS[k], wx, wy)) {
            m[my * HIT_MASK_W + mx] = 1;
            break;
          }
        }
      }
    }
    return m;
  }
  function maskHit(mask, nx, ny) {
    if (!(nx >= 0 && nx < 1 && ny >= 0 && ny < 1)) return false;
    var mx = Math.floor(nx * HIT_MASK_W);
    var my = Math.floor(ny * HIT_MASK_H);
    if (mx >= HIT_MASK_W) mx = HIT_MASK_W - 1;
    if (my >= HIT_MASK_H) my = HIT_MASK_H - 1;
    return mask[my * HIT_MASK_W + mx] === 1;
  }

  // assets/src/anim/library.js
  var CLIP_FADE_MS = 320;
  var HAPPY_CHANCE = 0.25;
  var CLIPS = {
    Idle: { src: "idle.webm", duration: 1.467, loop: true },
    Sad_Idle: { src: "sad_idle.webm", duration: 2.133, loop: true },
    Think_Idle: { src: "think_idle.webm", duration: 2.133, loop: true },
    Happy: { src: "happy.webm", duration: 2.833 },
    Sad_Begin: { src: "sad_begin.webm", duration: 2.567 },
    Sad_Exit: { src: "sad_exit.webm", duration: 2.567 },
    Think_Begin: { src: "think_begin.webm", duration: 1.567 },
    Think_Exit: { src: "think_exit.webm", duration: 1.567 },
    Celebrate: { src: "celebrate.webm", duration: 2 },
    Talk: { src: "talk.webm", duration: 5 },
    Interact_1: { src: "interact_1.webm", duration: 2.4 },
    Interact_2: { src: "interact_2.webm", duration: 2.167 }
  };
  var ANIMATION_NAMES = [
    "Idle",
    "Sad_Idle",
    "Think_Idle",
    "Happy",
    "Sad_Begin",
    "Think_Begin",
    "Celebrate",
    "Talk",
    "Interact_1",
    "Interact_2"
  ];

  // assets/src/audio.js
  var SOUND_FILES = ["click", "fail", "coin", "turnfail"];
  function createAudio(getSettings) {
    var audioCtx = null;
    var soundBuffers = {};
    var soundLoaded = false;
    function audioEnsure() {
      if (!audioCtx) {
        try {
          var Ctor = window.AudioContext || window.webkitAudioContext;
          if (Ctor) audioCtx = new Ctor();
        } catch (err) {
          audioCtx = null;
        }
      }
      if (audioCtx && audioCtx.state === "suspended") {
        try {
          audioCtx.resume().catch(function() {
          });
        } catch (err) {
        }
      }
      return audioCtx;
    }
    function loadSounds() {
      if (soundLoaded) return;
      soundLoaded = true;
      var ctx = audioEnsure();
      if (!ctx) return;
      SOUND_FILES.forEach(function(name) {
        soundBuffers[name] = null;
        fetch(PREFIX + "/assets/audio/" + name + ".ogg", { cache: "force-cache" }).then(function(r) {
          return r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)));
        }).then(function(buf) {
          return ctx.decodeAudioData(buf);
        }).then(function(decoded) {
          soundBuffers[name] = decoded;
        }).catch(function() {
          delete soundBuffers[name];
        });
      });
    }
    function playSound(name) {
      var s = getSettings();
      if (!s.sound) return;
      if (s.volume <= 0.01) return;
      var ctx = audioEnsure();
      if (!ctx) return;
      var buf = soundBuffers[name];
      if (buf === void 0) {
        loadSounds();
        return;
      }
      if (!buf) return;
      try {
        var src = ctx.createBufferSource();
        var gain = ctx.createGain();
        src.buffer = buf;
        gain.gain.value = Math.min(1, Math.max(0, s.volume));
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
      } catch (err) {
      }
    }
    function getState() {
      var s = getSettings();
      var out = {};
      Object.keys(soundBuffers).forEach(function(k) {
        out[k] = !!soundBuffers[k];
      });
      return { loaded: out, ctx: audioCtx ? audioCtx.state : null, enabled: s.sound, volume: s.volume };
    }
    return { ensure: audioEnsure, loadSounds, playSound, getState };
  }

  // assets/src/ui/layout.js
  function createLayout(deps) {
    var host = deps.host;
    var canvas = deps.canvas;
    var settings2 = deps.settings;
    var pet = deps.pet;
    var plateClearance = deps.plateClearance;
    function size() {
      return { w: host.offsetWidth || 0, h: host.offsetHeight || 0 };
    }
    function verticalBounds(height) {
      var room = window.innerHeight - height;
      var clearance = plateClearance ? plateClearance() : 0;
      if (!clearance) return { min: 0, max: Math.max(0, room) };
      if (settings2.platePosition === "top") return { min: clearance, max: Math.max(clearance, room) };
      var maxY = room - clearance;
      return { min: Math.min(0, maxY), max: maxY };
    }
    function clampPos(x, y) {
      var s = size();
      var maxX = Math.max(0, window.innerWidth - s.w);
      var yBounds = verticalBounds(s.h);
      return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(yBounds.min, y), yBounds.max) };
    }
    function applyPosition() {
      if (!pet.pos) return;
      host.style.left = Math.round(pet.pos.x) + "px";
      host.style.top = Math.round(pet.pos.y) + "px";
    }
    function setFlipped(next) {
      var value = !!next;
      if (pet.flipped === value) return;
      pet.flipped = value;
      canvas.style.transform = value ? "scaleX(-1)" : "";
    }
    function applyOpacity() {
      canvas.style.opacity = String(settings2.opacity);
    }
    function resolveFlip() {
      if (settings2.mirror === "always") {
        setFlipped(true);
        return;
      }
      if (settings2.mirror === "never") {
        setFlipped(false);
        return;
      }
      setFlipped(pet.anchor && pet.anchor.h === "left");
    }
    function defaultPos() {
      var s = size();
      return clampPos(window.innerWidth - s.w - 16, window.innerHeight - s.h - MARGIN);
    }
    function loadPos() {
      try {
        var raw = localStorage.getItem(POS_KEY);
        if (!raw) return null;
        var v = JSON.parse(raw);
        if (!v || typeof v.x !== "number" || typeof v.y !== "number") return null;
        return v;
      } catch (err) {
        return null;
      }
    }
    function savePos() {
      try {
        localStorage.setItem(POS_KEY, JSON.stringify({
          x: Math.round(pet.pos.x),
          y: Math.round(pet.pos.y),
          h: pet.anchor.h,
          v: pet.anchor.v,
          flipped: pet.flipped
        }));
      } catch (err) {
      }
    }
    function placeFromStorage() {
      var saved = loadPos();
      var s = size();
      if (saved) {
        pet.anchor = { h: saved.h || null, v: saved.v || null };
        var x = saved.x;
        var y = saved.y;
        if (saved.h === "right") x = window.innerWidth - s.w - MARGIN;
        if (saved.h === "left") x = MARGIN;
        if (saved.v === "bottom") y = window.innerHeight - s.h - MARGIN;
        if (saved.v === "top") y = MARGIN;
        pet.pos = clampPos(x, y);
      } else {
        pet.pos = defaultPos();
        pet.anchor = { h: "right", v: "bottom" };
      }
      resolveFlip();
      applyPosition();
    }
    function repositionForAnchor() {
      var s = size();
      var x = pet.pos ? pet.pos.x : window.innerWidth - s.w - MARGIN;
      var y = pet.pos ? pet.pos.y : window.innerHeight - s.h - MARGIN;
      if (pet.anchor && pet.anchor.h === "right") x = window.innerWidth - s.w - MARGIN;
      if (pet.anchor && pet.anchor.h === "left") x = MARGIN;
      if (pet.anchor && pet.anchor.v === "bottom") y = window.innerHeight - s.h - MARGIN;
      if (pet.anchor && pet.anchor.v === "top") y = MARGIN;
      pet.pos = clampPos(x, y);
      applyPosition();
    }
    function snapFactor() {
      var v = Number(settings2.snapStrength);
      if (!isFinite(v)) v = SNAP_STRENGTH_MAX;
      return Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, v)) / SNAP_STRENGTH_MAX;
    }
    function settle() {
      var s = size();
      var yBounds = verticalBounds(s.h);
      var h = null;
      var v = null;
      var zoneX = Math.max(0, window.innerWidth / 4 - s.w / 2) * snapFactor();
      var zoneY = Math.max(0, window.innerHeight / 4 - s.h / 2) * snapFactor();
      if (pet.pos.x < zoneX) h = "left";
      else if (pet.pos.x + s.w > window.innerWidth - zoneX) h = "right";
      if (pet.pos.y - yBounds.min < zoneY) v = "top";
      else if (yBounds.max - pet.pos.y < zoneY) v = "bottom";
      var targetX = h === "left" ? MARGIN : h === "right" ? window.innerWidth - s.w - MARGIN : pet.pos.x;
      var targetY = v === "top" ? MARGIN : v === "bottom" ? window.innerHeight - s.h - MARGIN : pet.pos.y;
      var topEasing = settings2.platePositionLocked && plateClearance?.() ? "ease" : "cubic-bezier(.34,1.56,.64,1)";
      host.style.transition = "left .22s cubic-bezier(.34,1.56,.64,1), top .22s " + topEasing + ", opacity .35s ease";
      pet.pos = clampPos(targetX, targetY);
      pet.anchor = { h, v };
      resolveFlip();
      applyPosition();
      savePos();
    }
    return {
      size,
      clampPos,
      applyPosition,
      setFlipped,
      applyOpacity,
      resolveFlip,
      defaultPos,
      loadPos,
      savePos,
      placeFromStorage,
      repositionForAnchor,
      settle
    };
  }

  // assets/src/ui/plate-format.js
  var PLATE_MAX_ROW_WIDTH = 250;
  var PLATE_LINE_HEIGHT = 18;
  var PLATE_PADDING_Y = 4;
  var PLATE_PADDING_X = 8;
  var PLATE_GROUP_GAP = 10;
  var PLATE_SEGMENT_GAP = 5;
  var PLATE_DOT_SIZE = 5;
  var PLATE_FONT_SIZE = 10.5;
  var LEVEL_WARN = 75;
  var LEVEL_ERROR = 90;
  function normalizeScheme(raw) {
    const text = String(raw === null || raw === void 0 ? "" : raw).trim().toLowerCase();
    if (!text || text === "normal" || text === "no-preference") return null;
    if (text === "dark") return "dark";
    if (text === "light") return "light";
    if (text.includes("dark") && !text.includes("light")) return "dark";
    if (text.includes("light") && !text.includes("dark")) return "light";
    return null;
  }
  function levelOf(percent) {
    if (percent === null || percent === void 0) return "idle";
    const value = Number(percent);
    if (!Number.isFinite(value)) return "idle";
    if (value >= LEVEL_ERROR) return "error";
    if (value >= LEVEL_WARN) return "warn";
    return "ok";
  }
  function formatPercent(percent) {
    if (percent === null || percent === void 0) return "--";
    const value = Number(percent);
    if (!Number.isFinite(value)) return "--";
    return Math.round(value) + "%";
  }
  function formatGigabytes(bytes) {
    if (bytes === null || bytes === void 0) return "--";
    const value = Number(bytes);
    if (!Number.isFinite(value) || value < 0) return "--";
    return (value / (1024 * 1024 * 1024)).toFixed(1) + "G";
  }
  function formatUnit(value, unit) {
    return Number.isFinite(value) ? Math.round(value) + unit : "--";
  }
  function formatPair(used, total) {
    const left = formatGigabytes(used);
    const right = formatGigabytes(total);
    return left === "--" || right === "--" ? "--" : left.slice(0, -1) + "/" + right;
  }
  function vramPercent(gpu) {
    if (!Number.isFinite(gpu.memUsed) || !Number.isFinite(gpu.memTotal) || gpu.memTotal <= 0) return null;
    return gpu.memUsed / gpu.memTotal * 100;
  }
  function buildSegments(sample, metrics = DEFAULT_PLATE_METRICS) {
    const s = sample || {};
    const selected = new Set(metrics);
    const segments = [];
    function add(id, tone, label, value, percent, suffix = "") {
      if (!selected.has(id) || value === "--") return;
      const level = percent === void 0 ? "ok" : levelOf(percent);
      segments.push({ key: id + suffix, metric: id, tone, text: label + " " + value, level });
    }
    const cpu = s.cpuDetail || {};
    add("cpuUsage", "cpu", "CPU", formatPercent(s.cpu), s.cpu);
    add("cpuBusiest", "cpu", "\u6700\u5FD9\u903B\u8F91\u6838", formatPercent(cpu.busiest), cpu.busiest);
    add("cpuClock", "cpu", "CPU \u9891\u7387", formatUnit(cpu.clock, " MHz"));
    add("cpuThreads", "cpu", "\u903B\u8F91\u5904\u7406\u5668", formatUnit(cpu.threads, ""));
    add("cpuModel", "cpu", "CPU", cpu.model || "--");
    const mem = s.mem || {};
    const available = Number.isFinite(mem.total) && Number.isFinite(mem.used) ? mem.total - mem.used : null;
    add("ramPercent", "mem", "\u5185\u5B58", formatPercent(mem.percent), mem.percent);
    add("ramUsed", "mem", "\u5185\u5B58", formatPair(mem.used, mem.total), mem.percent);
    add("ramAvailable", "mem", "\u53EF\u7528\u5185\u5B58", formatGigabytes(available));
    add("ramTotal", "mem", "\u5185\u5B58\u603B\u91CF", formatGigabytes(mem.total));
    const gpus = Array.isArray(s.gpus) ? s.gpus : [];
    for (let i = 0; i < gpus.length; i++) {
      const gpu = gpus[i] || {};
      const index = Number.isFinite(gpu.index) ? gpu.index : i;
      const label = gpus.length > 1 ? "GPU" + index : "GPU";
      const memory = gpus.length > 1 ? "\u663E\u5B58" + index : "\u663E\u5B58";
      const percent = vramPercent(gpu);
      const addGpu = (id, name, value, usage) => add(id, "gpu", name, value, usage, "-" + index);
      addGpu("gpuUsage", label, formatPercent(gpu.usage), gpu.usage);
      addGpu("gpuVramPercent", memory, formatPercent(percent), percent);
      addGpu("gpuVram", memory, formatPair(gpu.memUsed, gpu.memTotal), percent);
      addGpu("gpuTemp", label + " \u6E29\u5EA6", formatUnit(gpu.temp, "\xB0C"));
      addGpu("gpuClock", label + " \u9891\u7387", formatUnit(gpu.clock, " MHz"));
      addGpu("gpuMemClock", memory + "\u9891\u7387", formatUnit(gpu.memClock, " MHz"));
      addGpu("gpuMemActivity", memory + "\u8BFB\u5199", formatPercent(gpu.memActivity), gpu.memActivity);
      addGpu("gpuPower", label + " \u529F\u8017", formatUnit(gpu.power, " W"));
      addGpu("gpuPowerLimit", label + " \u529F\u8017\u4E0A\u9650", formatUnit(gpu.powerLimit, " W"));
      addGpu("gpuFan", label + " \u98CE\u6247", formatPercent(gpu.fan));
      addGpu("gpuState", label + " \u72B6\u6001", gpu.state || "--");
      addGpu("gpuModel", label, gpu.name || "--");
    }
    return segments;
  }

  // assets/src/ui/plate-settings.js
  function createPlateSettings(panel, settings2, onChange, readSample, getSample, reposition) {
    let status;
    const options = /* @__PURE__ */ new Map();
    const groups = [];
    function sync() {
      const selected = new Set(normalizePlateMetrics(settings2.plateMetrics));
      for (const [id, { checkbox, card }] of options) {
        checkbox.checked = selected.has(id);
        card.style.borderColor = checkbox.checked ? "#858bff" : "rgba(255,255,255,.14)";
        card.style.background = checkbox.checked ? "rgba(125,134,255,.19)" : "rgba(255,255,255,.04)";
      }
    }
    function build() {
      status = document.createElement("p");
      status.style.cssText = "margin:8px 0 0;color:#b9c1d8";
      status.setAttribute("role", "status");
      panel.appendChild(status);
      for (const [index, { label, metrics }] of PLATE_METRIC_GROUPS.entries()) {
        const heading = document.createElement("h3");
        heading.id = "dsh-closure-pet-plate-group-" + index;
        heading.textContent = label;
        heading.style.cssText = "font-size:12px;font-weight:600;margin:10px 0 5px;color:#b9c1d8";
        panel.appendChild(heading);
        const grid = document.createElement("div");
        grid.setAttribute("role", "group");
        grid.setAttribute("aria-labelledby", heading.id);
        grid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px";
        for (const [id, name] of metrics) {
          const card = document.createElement("label");
          card.style.cssText = "display:flex;align-items:center;gap:5px;padding:5px 6px;min-height:22px;overflow-wrap:anywhere;border:1px solid;border-radius:5px;cursor:pointer";
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.value = id;
          checkbox.style.cssText = "margin:0;flex:none;accent-color:#858bff";
          checkbox.addEventListener("change", () => {
            settings2.plateMetrics = [...options].filter(([, option]) => option.checkbox.checked).map(([key]) => key);
            sync();
            onChange();
          });
          const text = document.createElement("span");
          text.textContent = name;
          card.appendChild(checkbox);
          card.appendChild(text);
          grid.appendChild(card);
          options.set(id, { checkbox, card });
        }
        panel.appendChild(grid);
        groups.push({ heading, grid, metrics });
      }
    }
    function update(sample, loading = false) {
      if (!status || panel.hidden) return;
      const available = new Set(buildSegments(sample, PLATE_METRIC_IDS).map((segment) => segment.metric));
      for (const [id, { card }] of options) card.style.display = available.has(id) ? "flex" : "none";
      for (const { heading, grid, metrics } of groups) {
        const visible = metrics.some(([id]) => available.has(id));
        heading.style.display = visible ? "block" : "none";
        grid.style.display = visible ? "grid" : "none";
      }
      status.textContent = available.size ? "" : loading ? "\u6B63\u5728\u8BFB\u53D6\u786C\u4EF6\u6307\u6807\u2026" : "\u5F53\u524D\u6CA1\u6709\u53EF\u7528\u7684\u786C\u4EF6\u8BFB\u6570";
      status.style.display = available.size ? "none" : "block";
      reposition();
    }
    function open() {
      if (!status) build();
      sync();
      const sample = getSample?.();
      update(sample, !sample);
      readSample?.().then((next) => {
        if (!next && !getSample?.()) update(null);
      });
    }
    return { open, update };
  }

  // assets/src/ui/panel-controls.js
  var panelStyle = `
.cl-menu, .cl-menu * { box-sizing:border-box }
.cl-menu {
  --muted:#a4abc2; --accent:#b9b6ff; --hair:#ffffff17;
  position:fixed; z-index:2147482003; pointer-events:auto; padding:10px;
  width:min(234px,calc(100vw - 16px)); max-height:calc(100vh - 16px); overflow:auto;
  overscroll-behavior:contain; scrollbar-width:thin; color-scheme:dark;
  background:#1c1e29; color:#f1f2fb; border:1px solid #ffffff24; border-radius:15px;
  font:13px/1.5 "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;
  box-shadow:0 12px 34px #0005; font-variant-numeric:tabular-nums; user-select:none
}
.cl-menu [hidden], .cl-menu[hidden] { display:none }
.cl-menu button, .cl-menu input { font:inherit; color:inherit; margin:0; accent-color:#a09bff }
.cl-menu button {
  appearance:none; cursor:pointer; padding:6px 10px; border:0; border-radius:8px; background:#ffffff0e;
  text-align:center; white-space:nowrap; line-height:20px; font-size:12px
}
.cl-menu button:hover:enabled { filter:brightness(1.15) }
.cl-menu .cm-nav:hover { background:#ffffff0d }
.cl-menu :focus-visible { outline:2px solid var(--accent); outline-offset:1px }
.cl-menu button:disabled,.cl-menu input:disabled { cursor:default; opacity:.42 }
.cl-menu .cm-line { display:flex; align-items:center; justify-content:space-between; gap:6px }
.cl-menu .cm-actions { display:flex; gap:6px; margin-top:9px }
.cl-menu .cm-actions button { flex:1 }
.cl-menu .cm-primary, .cl-menu .cm-primary:hover:enabled { background:#6561c5; color:white }
.cl-menu .cm-nav { display:flex; align-items:center; width:100%; padding:9px 7px; gap:8px; background:none; font-size:13px }
.cl-menu .cm-nav svg { width:16px; height:16px; flex:none; color:var(--accent); fill:none; stroke:currentColor; stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round }
.cl-menu .cm-nav::after { content:""; width:5px; height:5px; border-top:1.5px solid; border-right:1.5px solid; transform:rotate(45deg); color:var(--muted); margin-right:3px }
.cl-menu .cm-nav[aria-expanded=true] { background:#9188ff26; color:#dddafe }
.cl-menu .cm-nav small { color:var(--muted); font-size:11px; margin-left:auto; overflow:hidden; text-overflow:ellipsis }
.cl-menu .cm-card {
  --tone:#ffabb3; padding:11px 12px; margin-bottom:7px; border-radius:10px;
  background:linear-gradient(120deg,#402e41,#302d47); border:1px solid #ffc2c61f
}
.cl-menu .cm-card[data-break] { --tone:#8eead7; background:linear-gradient(120deg,#203c3c,#2b3243) }
.cl-menu .cm-card strong { color:var(--tone); font-weight:600 }
.cl-menu .cm-card b { font:600 28px/36px "Segoe UI",system-ui,sans-serif; color:white }
.cl-menu .cm-card .cm-primary { color:#251e2b; background:var(--tone); font-weight:600 }
.cl-menu .cm-progress { height:3px; background:#ffffff1c; border-radius:3px; overflow:hidden; margin-top:5px }
.cl-menu .cm-progress div { height:100%; background:var(--tone) }
.cl-menu .cm-muted { font-size:12px; color:var(--muted) }
.cl-menu .cm-footer { border-top:1px solid var(--hair); padding-top:9px; margin-top:6px }
.cl-menu.cm-detail { width:min(294px,calc(100vw - 16px)); padding:13px 15px; z-index:2147482004 }
.cl-menu .cm-header { position:sticky; top:-13px; z-index:1; background:#1c1e29; margin-top:-13px; padding:13px 0 10px; border-bottom:1px solid var(--hair); font-size:15px }
.cl-menu .cm-header button { padding:3px 9px; color:#d5d7e9 }
.cl-menu .cm-row { min-height:38px; flex-wrap:wrap; color:#e2e4f2; gap:4px; margin:3px 0 }
.cl-menu .cm-row input[type=range] { min-width:52px; width:100%; flex:1; max-width:112px }
.cl-menu .cm-row output { width:37px; text-align:right; color:var(--accent); font-size:12px }
.cl-menu .cm-seg { display:flex; padding:2px; border-radius:8px; background:#12131d }
.cl-menu .cm-seg button { border-radius:6px; background:none; padding:3px 8px; color:#bdc0d5 }
.cl-menu .cm-seg [aria-pressed=true] { background:#544f95; color:white }
.cl-menu .cm-switch { width:32px; height:18px; padding:3px; background:#555969; border-radius:14px }
.cl-menu .cm-switch::after { content:""; display:block; border-radius:50%; width:12px; height:12px; background:#fff }
.cl-menu .cm-switch[aria-pressed=true] { background:#8279f6 }
.cl-menu .cm-switch[aria-pressed=true]::after { margin-left:auto }
.cl-menu .cm-note { font-size:11.5px; line-height:1.65; color:var(--muted); margin:5px 0 }
.cl-menu .cm-group { margin:8px 0; background:#ffffff08; border:1px solid var(--hair); border-radius:10px; padding:2px 10px }
.cl-menu .cm-time input { width:45px; text-align:center; border:0; background:none; appearance:textfield; padding:3px 0 }
.cl-menu .cm-time input::-webkit-inner-spin-button { appearance:none }
.cl-menu .cm-time button { font-size:16px; padding:3px 9px }
.cl-menu .cm-time { display:flex; background:#141520; border-radius:8px }
.cl-menu details summary { padding:8px 0; color:var(--accent); cursor:pointer }
`;
  function el(parent, tag, cls = "", text = "") {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  function button(parent, text, onClick, cls = "") {
    const b = el(parent, "button", cls, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function row(parent, label) {
    const line = el(parent, "div", "cm-line cm-row");
    el(line, "span", "", label);
    return line;
  }
  function controls(read, write, syncs) {
    function toggle(parent, label, key) {
      const b = button(row(parent, label), "", () => write(key, !read()[key]), "cm-switch");
      b.setAttribute("aria-label", label);
      syncs.push(() => b.setAttribute("aria-pressed", String(!!read()[key])));
      return b;
    }
    function segment(parent, label, key, choices) {
      const wrap = el(row(parent, label), "div", "cm-seg");
      for (const [value, text] of choices) {
        const b = button(wrap, text, () => write(key, value));
        syncs.push(() => b.setAttribute("aria-pressed", String(read()[key] === value)));
      }
    }
    function range(parent, label, key, min = 0, max = 1, step = 0.05) {
      const wrap = row(parent, label);
      wrap.firstChild.style.marginRight = "auto";
      const slider = el(wrap, "input");
      const output = el(wrap, "output");
      Object.assign(slider, { type: "range", min, max, step });
      slider.setAttribute("aria-label", label);
      slider.addEventListener("input", () => write(key, slider.valueAsNumber, false));
      syncs.push(() => {
        slider.value = read()[key];
        output.textContent = Math.round(slider.valueAsNumber * (max > 10 ? 1 : 100)) + "%";
      });
      return slider;
    }
    return { toggle, range, segment };
  }

  // assets/src/ui/pomodoro-panel.js
  function addPomodoroControls(home, durations, deps, sync) {
    const timer = deps.pomodoro;
    const card = el(home, "div", "cm-card");
    const top = el(card, "div", "cm-line");
    el(top, "strong", "", "\u756A\u8304\u949F");
    const stats = el(top, "span", "cm-muted");
    const line = el(card, "div", "cm-line");
    const clock = el(line, "b");
    const stage = el(line, "strong");
    const fill = el(el(card, "div", "cm-progress"), "div");
    const actions = el(card, "div", "cm-actions");
    const primary = button(actions, "", deps.togglePomodoro, "cm-primary");
    const reset = button(actions, "", () => {
      deps.alerts.clear();
      timer.reset();
    });
    const fields = el(durations, "div", "cm-group");
    const inputs = [];
    for (const [key, title] of Object.entries(PHASES)) {
      let set = function(minutes2) {
        timer.configure(key, minutes2);
        input.value = timer.snapshot().durations[key];
        sync();
      };
      const field = el(row(fields, title + " / \u5206\u949F"), "div", "cm-time");
      const less = button(field, "\u2212", () => set(input.valueAsNumber - 1));
      const input = el(field, "input");
      Object.assign(input, { type: "number", min: 1, max: 120 });
      const more = button(field, "+", () => set(input.valueAsNumber + 1));
      less.setAttribute("aria-label", "\u51CF\u5C11" + title + "\u65F6\u957F");
      input.setAttribute("aria-label", title + "\u5206\u949F");
      more.setAttribute("aria-label", "\u589E\u52A0" + title + "\u65F6\u957F");
      input.addEventListener("change", () => set(input.valueAsNumber));
      inputs.push((view) => {
        const value = view.durations[key];
        if (input !== document.activeElement || view.active) input.value = value;
        input.disabled = view.active;
        less.disabled = view.active || value <= 1;
        more.disabled = view.active || value >= 120;
      });
    }
    const hint = el(durations, "div", "cm-note");
    el(durations, "div", "cm-note", "\u6BCF\u5B8C\u6210 4 \u8F6E\u4E13\u6CE8\uFF0C\u81EA\u52A8\u8FDB\u5165\u4E00\u6B21\u957F\u4F11\u3002\u4F11\u606F\u7ED3\u675F\u540E\uFF0C\u624B\u52A8\u5F00\u59CB\u4E0B\u4E00\u8F6E\u3002");
    return (view) => {
      card.toggleAttribute("data-break", view.phase !== "focus");
      clock.textContent = view.text;
      stage.textContent = view.active ? view.label : "\u5F85\u5F00\u59CB";
      stats.textContent = "\u4ECA\u65E5 " + view.today + " \u8F6E";
      fill.style.width = view.progress * 100 + "%";
      primary.textContent = view.running ? "\u6682\u505C" : view.active ? "\u7EE7\u7EED" : "\u5F00\u59CB\u4E13\u6CE8";
      reset.textContent = view.phase === "focus" ? "\u91CD\u7F6E" : "\u8DF3\u8FC7\u4F11\u606F";
      reset.disabled = !view.active;
      hint.textContent = view.active ? "\u8BA1\u65F6\u4E2D\uFF0C\u91CD\u7F6E\u6216\u7ED3\u675F\u672C\u8F6E\u540E\u53EF\u4FEE\u6539\u65F6\u957F\u3002" : "\u53EF\u8BBE\u7F6E 1\u2013120 \u5206\u949F\u3002";
      inputs.forEach((sync2) => sync2(view));
    };
  }
  function addAlertControls(parent, deps, syncs, sync, close) {
    const alerts = deps.alerts;
    const ui = controls(alerts.options, async (key, value) => {
      if (key === "notify" && value) await alerts.enableNotifications();
      else alerts.set(key, value);
      sync();
    }, syncs);
    const visual = el(parent, "div", "cm-group");
    ui.toggle(visual, "\u5E86\u795D\u52A8\u4F5C", "motion");
    ui.toggle(visual, "\u756A\u8304\u949F\u6C14\u6CE1", "bubble");
    const confirm2 = ui.toggle(visual, "\u70B9\u51FB\u786E\u8BA4\u540E\u6536\u8D77", "confirm");
    const sound = el(parent, "div", "cm-group");
    ui.toggle(sound, "\u5230\u70B9\u94C3\u58F0", "bell");
    const bell = el(sound, "div");
    ui.range(bell, "\u94C3\u58F0\u97F3\u91CF", "volume");
    ui.segment(bell, "\u54CD\u94C3\u6B21\u6570", "repeats", [1, 2, 3].map((n) => [n, n + " \u6B21"]));
    const system = el(parent, "div", "cm-group");
    const speech = ui.toggle(system, "\u4E2D\u6587\u8BED\u97F3\u64AD\u62A5", "speech");
    const voiceHint = el(system, "div", "cm-note");
    const notify = ui.toggle(system, "\u7CFB\u7EDF\u901A\u77E5", "notify");
    const permissionHint = el(system, "div", "cm-note");
    const preview = button(el(parent, "div", "cm-actions"), "\u9884\u89C8\u4E13\u6CE8\u7ED3\u675F", () => {
      deps.audioEnsure();
      close();
      const durations = deps.pomodoro.snapshot().durations;
      alerts.trigger({ phase: "short", label: PHASES.short, durations });
    }, "cm-primary");
    syncs.push(() => {
      const opts = alerts.options();
      confirm2.parentNode.hidden = !opts.bubble;
      bell.hidden = !opts.bell;
      speech.disabled = !alerts.chineseVoice();
      if (speech.disabled) speech.setAttribute("aria-pressed", "false");
      voiceHint.textContent = speech.disabled ? "\u672A\u627E\u5230\u672C\u673A\u666E\u901A\u8BDD\u8BED\u97F3\u3002" : "\u4F7F\u7528\u7CFB\u7EDF\u8BED\u97F3\uFF0C\u97F3\u91CF\u8DDF\u968F\u300C\u58F0\u97F3\u4E0E\u8BED\u97F3\u300D\u3002";
      const permission = alerts.permission();
      notify.disabled = permission === "unsupported" || permission === "denied";
      if (permission !== "granted") notify.setAttribute("aria-pressed", "false");
      permissionHint.textContent = permission === "denied" ? "\u901A\u77E5\u5DF2\u88AB\u963B\u6B62\uFF0C\u8BF7\u5728\u6D4F\u89C8\u5668\u4E2D\u5141\u8BB8\u901A\u77E5\u3002" : permission === "unsupported" ? "\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u7CFB\u7EDF\u901A\u77E5\u3002" : "";
      permissionHint.hidden = !permissionHint.textContent;
      preview.disabled = !alerts.activeCount();
    });
  }

  // assets/src/ui/panel.js
  var icons = {
    time: "M9 2h6m-3 0v3m7 1 1.5-1.5M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 8v5l3 2",
    alarm: "M5 11a7 7 0 1 1 14 0l2 6H3l2-6M10 20q2 3 4 0M12 4V2",
    plate: "M3 5h18v13H3zM7 14v-3m5 3V8m5 6v-1M9 21h6",
    look: "M4 3h16v13H9l-5 5zM8 9h8m-8 3h5",
    sound: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14"
  };
  function menuLayout(x, y, size, home, detail, width, height) {
    const gap = 8;
    const clamp = (n, max) => Math.max(gap, Math.min(Math.round(n), max - gap));
    let left = clamp(x + (size.w - home.w) / 2, width - home.w);
    let top = y - home.h - gap;
    if (top < gap) top = y + size.h + gap;
    top = clamp(top, height - home.h);
    const single = !!detail && width < home.w + detail.w + gap * 3;
    let sideLeft = left;
    if (detail && !single) {
      const roomRight = left + home.w + detail.w + 2 * gap <= width;
      const roomLeft = left >= detail.w + gap * 2;
      if (roomRight || !roomLeft && x + size.w / 2 < width / 2) {
        left = Math.min(left, width - detail.w - home.w - gap * 2);
        sideLeft = left + home.w + gap;
      } else {
        left = Math.max(left, detail.w + gap * 2);
        sideLeft = left - detail.w - gap;
      }
    } else if (single) sideLeft = clamp(x + (size.w - detail.w) / 2, width - detail.w);
    return { left, top, single, sideLeft, sideTop: clamp(top, height - (detail?.h || 0)) };
  }
  function createPanel(deps) {
    const { settings: settings2, pomodoro, alerts } = deps;
    const syncs = [];
    let home, detail, heading, backButton, current2, metrics, updatePomodoro;
    let resizeObserver, picker;
    const isOpen = () => !!home && !home.hidden;
    function sync() {
      for (const fn of syncs) fn();
      if (updatePomodoro) updatePomodoro(pomodoro.snapshot());
    }
    function reposition() {
      if (!isOpen() || !deps.pet.pos) return;
      const measure = (node) => ({ w: node.offsetWidth, h: node.offsetHeight });
      const { x, y } = deps.pet.pos;
      const pos = menuLayout(x, y, deps.size(), measure(home), current2 && measure(detail), window.innerWidth, window.innerHeight);
      home.style.left = pos.left + "px";
      home.style.top = pos.top + "px";
      home.style.visibility = pos.single ? "hidden" : "";
      detail.style.left = pos.sideLeft + "px";
      detail.style.top = pos.sideTop + "px";
    }
    function select(item) {
      if (current2) {
        picker.open = false;
        current2.body.hidden = true;
        current2.trigger.setAttribute("aria-expanded", "false");
      }
      current2 = item;
      detail.hidden = !item;
      if (item) {
        item.trigger.setAttribute("aria-expanded", "true");
        heading.textContent = item.title;
        item.body.hidden = false;
        detail.scrollTop = 0;
        sync();
        reposition();
        backButton.focus({ preventScroll: true });
      } else reposition();
    }
    function back() {
      if (!current2) return close();
      const trigger = current2.trigger;
      select(null);
      trigger.focus({ preventScroll: true });
    }
    function close() {
      if (!home) return;
      home.hidden = true;
      select(null);
    }
    function build() {
      home = el(document.body, "section", "cl-menu");
      home.id = "dsh-closure-pet-settings";
      home.setAttribute("aria-label", "\u684C\u5BA0\u8BBE\u7F6E");
      home.hidden = true;
      el(home, "style", "", panelStyle);
      detail = el(document.body, "section", "cl-menu cm-detail");
      detail.id = "dsh-closure-pet-panel";
      detail.hidden = true;
      const header = el(detail, "div", "cm-line cm-header");
      heading = el(header, "strong");
      heading.id = "dsh-closure-pet-panel-title";
      detail.setAttribute("aria-labelledby", heading.id);
      backButton = button(header, "\u8FD4\u56DE", back);
      const quick = el(home, "div");
      const nav = el(home, "div");
      function page(id, title, summary) {
        const body = el(detail, "div");
        body.hidden = true;
        body.id = "dsh-closure-pet-menu-" + id;
        const trigger = button(nav, "", () => current2?.body === body ? back() : select({ body, title, trigger }), "cm-nav");
        trigger.setAttribute("aria-label", title);
        trigger.setAttribute("aria-controls", body.id);
        trigger.setAttribute("aria-expanded", "false");
        trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[id] + '"/></svg>';
        el(trigger, "span", "", title);
        const status = el(trigger, "small");
        syncs.push(() => {
          status.textContent = summary();
        });
        return body;
      }
      if (pomodoro) {
        const time = page("time", "\u8BA1\u65F6\u65F6\u957F", () => Object.values(pomodoro.snapshot().durations).join(" / ") + " \u5206");
        updatePomodoro = addPomodoroControls(quick, time, deps, sync);
        const alarm = page("alarm", "\u5230\u70B9\u63D0\u9192", () => {
          const count = alerts.activeCount();
          return count ? count + " \u9879\u5F00\u542F" : "\u5DF2\u5173\u95ED";
        });
        addAlertControls(alarm, deps, syncs, sync, close);
        window.speechSynthesis?.addEventListener("voiceschanged", sync);
      }
      function previewSound() {
        if (settings2.sound) {
          deps.audioEnsure();
          deps.loadSounds();
          deps.playSound("click");
        }
      }
      const ui = controls(() => settings2, (key, value, immediate = true) => {
        if (key === "sound" || key === "volume" || key === "bubble") {
          const pref = key === "sound" ? "bell" : key;
          alerts?.set(pref, alerts.options()[pref]);
        }
        settings2[key] = value;
        deps.saveSettings(immediate);
        if (key === "mirror") deps.resolveFlip();
        if (key === "size") {
          deps.layout();
          deps.repositionForAnchor();
        }
        if (key === "opacity") deps.applyOpacity();
        if (key.startsWith("bubble")) {
          if (settings2.bubble) deps.refreshBubble();
          else deps.hideBubble();
        }
        if (key === "sound") previewSound();
        if (["plate", "schedulePlate", "pomodoroPlate", "platePosition", "platePositionLocked"].includes(key)) deps.applyPlate();
        sync();
      }, syncs);
      const plate = page("plate", "\u6302\u724C\u663E\u793A", () => {
        const count = [settings2.schedulePlate, settings2.pomodoroPlate, settings2.plate].filter(Boolean).length;
        return count ? (settings2.platePosition === "top" ? "\u4E0A\u65B9" : "\u4E0B\u65B9") + " \xB7 " + count + " \u9879" : "\u5DF2\u5173\u95ED";
      });
      const items = el(plate, "div", "cm-group");
      ui.toggle(items, "\u65E5\u7A0B\u6302\u724C", "schedulePlate");
      ui.toggle(items, "\u756A\u8304\u949F\u6302\u724C", "pomodoroPlate");
      ui.toggle(items, "\u786C\u4EF6\u6302\u724C", "plate");
      ui.segment(plate, "\u6302\u724C\u4F4D\u7F6E", "platePosition", [["bottom", "\u4E0B\u65B9"], ["top", "\u4E0A\u65B9"]]);
      ui.toggle(plate, "\u56FA\u5B9A\u6302\u724C\u4F4D\u7F6E", "platePositionLocked");
      picker = el(plate, "details");
      el(picker, "summary", "", "\u9009\u62E9\u786C\u4EF6\u6307\u6807");
      const grid = el(picker, "div");
      grid.id = "dsh-closure-pet-plate-settings";
      metrics = createPlateSettings(grid, settings2, () => {
        deps.saveSettings(false);
        deps.applyPlate();
      }, deps.readPlateSample, deps.getPlateSample, reposition);
      picker.addEventListener("toggle", () => {
        grid.hidden = !picker.open;
        if (picker.open) metrics.open();
        reposition();
      });
      const look = page("look", "\u5916\u89C2\u4E0E\u6C14\u6CE1", () => Math.round(settings2.size * 100) + "%");
      ui.segment(look, "\u955C\u50CF", "mirror", [["auto", "\u81EA\u52A8"], ["always", "\u59CB\u7EC8"], ["never", "\u4E0D\u955C\u50CF"]]);
      ui.range(look, "\u5927\u5C0F", "size", SIZE_MIN, SIZE_MAX);
      ui.range(look, "\u900F\u660E\u5EA6", "opacity", 0.3, 1);
      ui.range(look, "\u5438\u9644\u5F3A\u5EA6", "snapStrength", SNAP_STRENGTH_MIN, SNAP_STRENGTH_MAX, 5);
      const bubble = el(look, "div", "cm-group");
      ui.toggle(bubble, "\u65E5\u5E38\u6C14\u6CE1", "bubble");
      ui.segment(bubble, "\u6C14\u6CE1\u5185\u5BB9", "bubbleClock", [[true, "\u65E5\u7A0B"], [false, "\u8D26\u5355"]]);
      ui.range(bubble, "\u6C14\u6CE1\u5927\u5C0F", "bubbleScale", BUBBLE_SCALE_MIN, BUBBLE_SCALE_MAX, 5);
      ui.toggle(bubble, "\u5206\u7EA7\u5B57\u4F53", "bubbleTiers");
      const sound = page("sound", "\u58F0\u97F3\u4E0E\u8BED\u97F3", () => [settings2.sound && "\u97F3\u6548", settings2.voice && "\u8BED\u97F3"].filter(Boolean).join(" \xB7 ") || "\u5DF2\u5173\u95ED");
      const effects = el(sound, "div", "cm-group");
      ui.toggle(effects, "\u97F3\u6548", "sound");
      ui.range(effects, "\u97F3\u6548\u97F3\u91CF", "volume").addEventListener("change", previewSound);
      const voice = el(sound, "div", "cm-group");
      ui.toggle(voice, "\u89D2\u8272\u8BED\u97F3", "voice");
      ui.segment(voice, "\u8BED\u97F3\u8BED\u8A00", "voiceLang", [["zh", "\u4E2D\u6587"], ["ja", "\u65E5\u8BED"]]);
      ui.range(voice, "\u8BED\u97F3\u97F3\u91CF", "voiceVolume");
      el(voice, "div", "cm-note", "\u751F\u6210\u4E0E\u526A\u5207\uFF1A\u8BF7\u524D\u5F80 DSH \u8BBE\u7F6E \u2192 \u53EF\u9732\u5E0C\u5C14\u684C\u5BA0 \u2192 \u8BED\u97F3\u5DE5\u4F5C\u53F0\u3002");
      el(sound, "div", "cm-note", "\u756A\u8304\u949F\u94C3\u58F0\u548C\u64AD\u62A5\u8BF7\u5728\u300C\u5230\u70B9\u63D0\u9192\u300D\u4E2D\u8BBE\u7F6E\u3002");
      const footer = el(home, "div", "cm-actions cm-footer");
      button(footer, "\u91CD\u7F6E\u4F4D\u7F6E", () => {
        deps.resetPosition();
        reposition();
      });
      button(footer, "\u5B8C\u6210", close, "cm-primary");
      resizeObserver = new ResizeObserver(reposition);
      resizeObserver.observe(home);
      resizeObserver.observe(detail);
    }
    function open() {
      if (!home) build();
      home.hidden = false;
      sync();
      reposition();
    }
    return {
      open,
      close,
      back,
      isOpen,
      reposition,
      contains: (target) => !!(target && isOpen() && (home.contains(target) || detail.contains(target))),
      updatePomodoro: (view) => updatePomodoro?.(view),
      updatePlateMetrics: (sample) => {
        if (picker?.open && isOpen()) metrics.update(sample);
      },
      dispose() {
        resizeObserver?.disconnect();
        window.speechSynthesis?.removeEventListener("voiceschanged", sync);
        home?.remove();
        detail?.remove();
        home = detail = null;
      }
    };
  }

  // assets/src/ui/clocktext.js
  var WEEKDAYS2 = ["\u661F\u671F\u65E5", "\u661F\u671F\u4E00", "\u661F\u671F\u4E8C", "\u661F\u671F\u4E09", "\u661F\u671F\u56DB", "\u661F\u671F\u4E94", "\u661F\u671F\u516D"];
  var QUOTES = [
    "\u535A\u58EB\uFF0C\u4ECA\u5929\u4E5F\u8F9B\u82E6\u4E86\uFF5E",
    "\u963F\u7C73\u5A05\u5728\u5462\uFF0C\u6709\u4E8B\u968F\u65F6\u53EB\u6211\uFF01",
    "\u518D\u5FD9\u4E5F\u8981\u8BB0\u5F97\u559D\u6C34\u54E6\u3002",
    "\u7F57\u5FB7\u5C9B\u4ECA\u65E5\u4E5F\u5728\u6B63\u5E38\u8FD0\u8F6C\uFF01",
    "\u8FD8\u6709\u4E00\u4F1A\u513F\u5C31\u4E0B\u73ED\u5566\uFF0C\u575A\u6301\u4E00\u4E0B\uFF01",
    "\u8981\u662F\u7D2F\u4E86\uFF0C\u5C31\u628A\u4E8B\u60C5\u4EA4\u7ED9\u660E\u5929\u7684\u81EA\u5DF1\u5427\u3002",
    "\u963F\u7C73\u5A05\u628A\u4ECA\u5929\u7684\u8FDB\u5EA6\u90FD\u8BB0\u597D\u4E86\u3002",
    "\u535A\u58EB\u7684\u684C\u9762\uFF0C\u6211\u6765\u5B88\u62A4\uFF01",
    "\u522B\u5FD8\u4E86\u4F38\u4E2A\u61D2\u8170\u5440\u3002",
    "\u4ECA\u5929\u7684\u535A\u58EB\u4E5F\u5F88\u52AA\u529B\u5462\u3002",
    "\u8981\u4E0D\u8981\u5148\u5403\u70B9\u4E1C\u897F\u518D\u7EE7\u7EED\uFF1F",
    "\u6587\u4EF6\u5DF2\u7ECF\u6392\u597D\u961F\u7B49\u4F60\u5566\u3002",
    "\u6DF1\u547C\u5438\u2014\u2014\u7136\u540E\u7EE7\u7EED\uFF01",
    "\u6211\u628A\u706F\u5149\u8C03\u4EAE\u4E86\u4E00\u70B9\u70B9\uFF0C\u770B\u5F97\u6E05\u5417\uFF1F",
    "\u563F\u563F\uFF0C\u88AB\u535A\u58EB\u53D1\u73B0\u6211\u5728\u5077\u770B\u65F6\u95F4\u4E86\u3002"
  ];
  function pad2(n) {
    var v = Number(n) || 0;
    return (v < 10 ? "0" : "") + v;
  }
  function parseOffwork(text) {
    var m = OFFWORK_RE.exec(String(text || ""));
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function spanText(minutes2) {
    var total = Math.max(0, Math.round(Number(minutes2) || 0));
    var hours = Math.floor(total / 60);
    var mins = total % 60;
    if (!hours) return mins + " \u5206";
    return pad2(hours) + " \u65F6 " + pad2(mins) + " \u5206";
  }
  function until(label, target, now, off) {
    const remaining = minutes(target) - now;
    return { off, label, target, remaining, countdown: label + " \u8FD8\u6709 " + spanText(remaining) };
  }
  function scheduleInfo(day, now) {
    const last = day.filter((slot) => slot.enabled).at(-1);
    if (!last) return { off: true, offwork: "", countdown: "\u4ECA\u5929\u4F11\u606F\uFF0C\u597D\u597D\u653E\u677E\u5427\uFF5E" };
    const offwork = last.end;
    let started = false;
    for (const [i, slot] of day.entries()) {
      if (!slot.enabled) continue;
      if (now < minutes(slot.start)) {
        const label = started ? i === 2 ? "\u8DDD\u665A\u73ED" : "\u8DDD\u4E0B\u5348\u4E0A\u73ED" : "\u8DDD\u4E0A\u73ED";
        return { offwork, ...until(label, slot.start, now, true) };
      }
      if (now < minutes(slot.end)) {
        const label = endLabel(day, i);
        return { offwork, ...until("\u8DDD" + label, slot.end, now, false) };
      }
      started = true;
    }
    return { off: true, offwork, countdown: "\u4ECA\u5929\u5DF2\u7ECF\u4E0B\u73ED\u5566\uFF0C\u65E9\u70B9\u4F11\u606F~" };
  }
  function clockInfo(now, offworkText, schedule) {
    var d = now instanceof Date ? now : /* @__PURE__ */ new Date();
    var off = parseOffwork(offworkText);
    if (off === null) off = parseOffwork(OFFWORK_DEFAULT);
    var cur = d.getHours() * 60 + d.getMinutes();
    const offwork = pad2(Math.floor(off / 60)) + ":" + pad2(off % 60);
    const status = schedule?.enabled ? scheduleInfo(schedule.days[weekday(d)], cur) : off > cur ? { offwork, ...until("\u8DDD\u4E0B\u73ED", offwork, cur, false) } : { offwork, off: true, countdown: "\u4ECA\u5929\u5DF2\u7ECF\u4E0B\u73ED\u5566\uFF0C\u65E9\u70B9\u4F11\u606F~" };
    var info = {
      time: pad2(d.getHours()) + ":" + pad2(d.getMinutes()),
      date: d.getMonth() + 1 + "\u6708" + d.getDate() + "\u65E5 " + WEEKDAYS2[d.getDay()],
      ...status
    };
    return info;
  }
  var quoteIndex = -1;
  function nextQuote() {
    quoteIndex = (quoteIndex + 1) % QUOTES.length;
    return QUOTES[quoteIndex];
  }

  // assets/src/ui/bubble.js
  var FILE_ACTIONS = /* @__PURE__ */ new Map([
    ["read", "\u8BFB\u53D6"],
    ["write", "\u5199\u5165"],
    ["edit", "\u7F16\u8F91"],
    ["apply_patch", "\u4FEE\u6539"]
  ]);
  function summarizeApproval(request2) {
    const tool = request2.tool;
    const detail = String(request2.detail || "").replace(/\s+/g, " ").trim();
    const fileAction = FILE_ACTIONS.get(tool);
    if (fileAction) {
      const files = tool === "apply_patch" ? detail.split("\u3001") : [detail];
      const filename = files[0].split(/[\\/]/).filter(Boolean).pop();
      return filename ? fileAction + " " + filename + (files.length > 1 ? " \u7B49\u6587\u4EF6" : "") : fileAction + "\u6587\u4EF6";
    }
    if (tool === "bash" || tool === "shell" || tool === "exec_command") {
      return detail ? "\u6267\u884C\u547D\u4EE4 \xB7 " + detail : "\u6267\u884C\u547D\u4EE4";
    }
    return [tool ? "\u8C03\u7528 " + tool : "", detail].filter(Boolean).join(" \xB7 ") || "\u8BF7\u5728\u4F1A\u8BDD\u4E2D\u67E5\u770B\u8BF7\u6C42";
  }
  function createBubble(deps) {
    var getState = deps.getState;
    var pet = deps.pet;
    var size = deps.size;
    var settings2 = deps.settings;
    var container = deps.container;
    var BUBBLE_FONT = '"ArkPixel12", ui-monospace, monospace';
    var APPROVAL_FONT = '"Segoe UI", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif';
    var BUBBLE_SIZE = 24;
    var BUBBLE_SIZE_MID = 36;
    var BUBBLE_SIZE_BIG = 48;
    var BUBBLE_LINE = 30;
    var BUBBLE_PAD = 12;
    var BUBBLE_HIDE_MS = 5200;
    var BUBBLE_MIN_MS = 4200;
    var BUBBLE_CHAR_MS = 90;
    var BUBBLE_CORNER = 6;
    var TAIL_W = 14;
    var TAIL_H = 10;
    function bubbleFactor() {
      var v = Number(settings2.bubbleScale);
      if (!isFinite(v)) v = 100;
      return Math.min(200, Math.max(50, v)) / 100;
    }
    function bubblePx(base2) {
      return Math.max(1, Math.round(base2 * bubbleFactor()));
    }
    function fontPx(size2) {
      return approval ? Math.max(12, bubblePx(size2)) : bubblePx(size2);
    }
    function bubbleLineH(size2) {
      if (approval) return Math.ceil(fontPx(size2) * 1.4);
      var base2 = size2 >= BUBBLE_SIZE_BIG ? 56 : size2 >= BUBBLE_SIZE_MID ? 44 : BUBBLE_LINE;
      return Math.max(1, Math.round(base2 * bubbleFactor()));
    }
    var bubbleEl = null;
    var bubbleTextEl = null;
    var bubbleTailEl = null;
    var bubbleSvg = null;
    var bubbleW = 0;
    var bubbleH = 0;
    var bubbleTailCenter = 0;
    var bubbleTailUp = false;
    var bubbleHideTimer = 0;
    var bubbleTickTimer = 0;
    var approval = null;
    var approvalCount = 0;
    let alarm = null;
    let alarmButton;
    let alarmTimeout;
    function dismissAlarm() {
      clearTimeout(alarmTimeout);
      alarm = null;
      if (!approval && bubbleMode === "alarm") hideBubble();
    }
    function presentAlarm() {
      if (!alarm || approval) return;
      clearTimeout(alarmTimeout);
      hideBubble();
      bubbleMode = "alarm";
      bubbleShown = true;
      refreshBubble();
      popBubbleIn();
      if (!alarm.confirm) alarmTimeout = setTimeout(dismissAlarm, 7500);
    }
    function showAlarm(copy, confirm2, onConfirm) {
      alarm = { copy, confirm: confirm2, onConfirm };
      presentAlarm();
    }
    function renderAlarm() {
      if (!alarmButton) {
        alarmButton = document.createElement("button");
        alarmButton.type = "button";
        alarmButton.dataset.petInteractive = "";
        alarmButton.style.cssText = 'position:absolute;box-sizing:border-box;left:0;top:0;width:max-content;max-width:calc(100vw - 20px);padding:10px 14px;background:#232333;color:#faf9ff;border:1px solid #686485;border-radius:13px;box-shadow:0 5px 15px #0003;font:13px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;text-align:left;pointer-events:auto;cursor:pointer;white-space:normal';
        const title2 = document.createElement("strong");
        title2.style.cssText = "display:block;font-size:15px";
        const action2 = document.createElement("span");
        action2.style.cssText = "display:block;margin-top:5px;text-align:right;color:#c3bcff;font-size:12px";
        alarmButton.append(title2, document.createElement("span"), action2);
        alarmButton.addEventListener("click", () => {
          alarm?.onConfirm();
          dismissAlarm();
        });
        bubbleEl.appendChild(alarmButton);
      }
      bubbleTextEl.style.display = bubbleSvg.style.display = "none";
      alarmButton.style.display = "block";
      const [title, body, action] = alarmButton.children;
      title.textContent = alarm.copy.title;
      title.style.color = alarm.copy.event === "focus-complete" ? "#86ead1" : "#ffabb3";
      body.textContent = alarm.copy.body;
      action.textContent = alarm.confirm ? "\u77E5\u9053\u4E86 \u2713" : "\u70B9\u51FB\u6536\u8D77";
      bubbleW = alarmButton.offsetWidth;
      bubbleH = alarmButton.offsetHeight;
      bubbleEl.style.width = bubbleW + "px";
      bubbleEl.style.height = bubbleH + "px";
      placeBubble();
    }
    function hideBubble() {
      if (alarmButton) alarmButton.style.display = "none";
      bubbleShown = false;
      approval = null;
      bubbleDialogText = "";
      bubbleDialogUntil = 0;
      bubbleEventRows = null;
      bubbleEventText = "";
      if (bubbleEl) {
        try {
          bubbleEl.getAnimations().forEach(function(a) {
            a.cancel();
          });
        } catch (err) {
        }
        bubbleEl.style.opacity = "0";
      }
      if (bubbleTickTimer) {
        clearInterval(bubbleTickTimer);
        bubbleTickTimer = 0;
      }
      if (bubbleHideTimer) {
        clearTimeout(bubbleHideTimer);
        bubbleHideTimer = 0;
      }
    }
    var bubbleEventText = "";
    var bubbleEventRows = null;
    var bubbleEventUntil = 0;
    var bubbleDialogText = "";
    var bubbleDialogUntil = 0;
    var bubbleQuote = "";
    var bubbleMode = "info";
    function ensureFont() {
      if (document.getElementById("dsh-closure-pet-font")) return;
      var st = document.createElement("style");
      st.id = "dsh-closure-pet-font";
      st.textContent = '@font-face{font-family:ArkPixel12;src:url("' + PREFIX + '/assets/fonts/ark-pixel-12px-zh_hans.woff2") format("woff2");font-display:block}';
      document.head.appendChild(st);
      try {
        document.fonts.load("12px ArkPixel12").then(function() {
          if (bubbleShown) refreshBubble();
        }).catch(function() {
        });
      } catch (err) {
      }
    }
    function ensureBubble() {
      if (bubbleEl) return;
      bubbleEl = document.createElement("div");
      bubbleEl.id = "dsh-closure-pet-bubble";
      bubbleEl.style.cssText = [
        "position:fixed",
        "left:0",
        "top:0",
        "z-index:2147482002",
        "pointer-events:none",
        "opacity:0",
        "transform-origin:center bottom",
        "filter:none"
      ].join(";");
      bubbleSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      bubbleSvg.setAttribute("shape-rendering", "crispEdges");
      bubbleSvg.style.cssText = "position:absolute;left:0;top:0;overflow:visible";
      bubbleEl.appendChild(bubbleSvg);
      bubbleTextEl = document.createElement("div");
      bubbleTextEl.style.cssText = [
        "position:absolute",
        "white-space:pre",
        "font-family:" + BUBBLE_FONT,
        "font-size:" + bubblePx(BUBBLE_SIZE) + "px",
        "line-height:" + bubbleLineH(BUBBLE_SIZE) + "px",
        "color:#20232a",
        "letter-spacing:0",
        "-webkit-font-smoothing:none",
        "font-smooth:never",
        "text-rendering:geometricPrecision"
      ].join(";");
      bubbleEl.appendChild(bubbleTextEl);
      (container || document.body).appendChild(bubbleEl);
    }
    var BUBBLE_MAX_W = 420;
    function measureText(text, size2, bold) {
      var px = fontPx(size2 || BUBBLE_SIZE);
      var cv = measureText._cv || (measureText._cv = document.createElement("canvas"));
      var ctx = cv.getContext("2d");
      ctx.font = (approval && bold ? "600 " : "") + px + "px " + (approval ? APPROVAL_FONT : BUBBLE_FONT);
      return ctx.measureText(text).width;
    }
    function wrapText(text, maxWidth, size2) {
      if (measureText(text, size2) <= maxWidth) return [text];
      var out = [];
      var cur = "";
      var lastSpace = -1;
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (cur && measureText(cur + ch, size2) > maxWidth) {
          if (lastSpace > 0 && measureText(cur.slice(0, lastSpace), size2) > maxWidth * 0.45) {
            out.push(cur.slice(0, lastSpace));
            cur = cur.slice(lastSpace + 1) + ch;
          } else {
            out.push(cur);
            cur = ch;
          }
          lastSpace = -1;
        } else {
          cur += ch;
        }
        if (ch === " ") lastSpace = cur.length - 1;
      }
      if (cur) out.push(cur);
      return out;
    }
    function bubblePath(w, h, tailX, tailUp) {
      var c = bubblePx(BUBBLE_CORNER);
      var t = bubblePx(TAIL_H);
      var tw = bubblePx(TAIL_W);
      if (!tailUp) {
        var bodyH = h - t;
        return [
          "M",
          c,
          0,
          "H",
          w - c,
          "V",
          c,
          "H",
          w,
          "V",
          bodyH - c,
          "H",
          w - c,
          "V",
          bodyH,
          "H",
          tailX + tw,
          "V",
          h,
          "H",
          tailX,
          "V",
          bodyH,
          "H",
          c,
          "V",
          bodyH - c,
          "H",
          0,
          "V",
          c,
          "Z"
        ].join(" ");
      }
      var top = t;
      return [
        "M",
        c,
        top,
        "H",
        tailX,
        "V",
        0,
        "H",
        tailX + tw,
        "V",
        top,
        "H",
        w - c,
        "V",
        top + c,
        "H",
        w,
        "V",
        h - c,
        "H",
        w - c,
        "V",
        h,
        "H",
        c,
        "V",
        h - c,
        "H",
        0,
        "V",
        top + c,
        "H",
        c,
        "Z"
      ].join(" ");
    }
    function drawBubbleFrame() {
      var w = bubbleW;
      var h = bubbleH;
      var tw = bubblePx(TAIL_W);
      var tailX = Math.round(Math.min(
        Math.max(8, bubbleTailCenter - tw / 2),
        w - tw - 8
      ));
      bubbleSvg.setAttribute("width", String(w + 6));
      bubbleSvg.setAttribute("height", String(h + 6));
      bubbleSvg.setAttribute("viewBox", `0 0 ${w + 6} ${h + 6}`);
      var d = bubblePath(w, h, tailX, bubbleTailUp);
      bubbleSvg.innerHTML = '<path d="' + d + '" fill="#000" fill-opacity=".32" transform="translate(3,3)"/><path d="' + d + '" fill="#ffffff" stroke="#20232a" stroke-width="2"/>';
    }
    function normalizeRows(rows) {
      var out = [];
      var tiers = settings2.bubbleTiers !== false;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (r === null || r === void 0) continue;
        if (typeof r === "string") out.push({ text: r, size: BUBBLE_SIZE });
        else out.push({
          text: String(r.text === void 0 || r.text === null ? "" : r.text),
          size: tiers ? r.size || BUBBLE_SIZE : BUBBLE_SIZE,
          color: tiers ? r.color || "" : "",
          bold: tiers ? !!r.bold : false
        });
      }
      return out;
    }
    function escapeHtml(s) {
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    function renderBubble(rows, tailCenterX, tailUp) {
      if (!approval) ensureFont();
      ensureBubble();
      var pad = approval ? Math.max(8, bubblePx(10)) : bubblePx(BUBBLE_PAD);
      var maxW = approval ? Math.max(1, Math.min(Math.max(208, bubblePx(320)), window.innerWidth - pad * 2 - 26)) : bubblePx(BUBBLE_MAX_W);
      if (!approval) {
        var flat = [];
        for (var row2 of normalizeRows(rows)) {
          for (var segment of row2.text.split(/\r?\n/)) {
            for (var part of wrapText(segment, maxW, row2.size)) flat.push({ ...row2, text: part });
          }
        }
        rows = flat;
      }
      var widest = 0;
      var totalH = 0;
      for (var i = 0; i < rows.length; i++) {
        widest = Math.max(widest, measureText(rows[i].text, rows[i].size, rows[i].bold));
        totalH += bubbleLineH(rows[i].size);
      }
      if (approval) widest = Math.min(widest, maxW);
      var tailH = bubblePx(TAIL_H);
      var w = Math.ceil(widest) + pad * 2 + 4;
      var h = totalH + pad * 2 + tailH;
      w = Math.ceil(w / 2) * 2;
      h = Math.ceil(h / 2) * 2;
      bubbleW = w;
      bubbleH = h;
      bubbleEl.style.width = w + 6 + "px";
      bubbleEl.style.height = h + 6 + "px";
      bubbleTailCenter = tailCenterX || w / 2;
      bubbleTailUp = !!tailUp;
      drawBubbleFrame();
      bubbleTextEl.style.left = pad + 2 + "px";
      bubbleTextEl.style.top = (tailUp ? tailH : 0) + pad + 1 + "px";
      bubbleTextEl.style.width = approval ? Math.ceil(widest) + "px" : "";
      bubbleTextEl.style.fontFamily = approval ? APPROVAL_FONT : BUBBLE_FONT;
      bubbleTextEl.style.webkitFontSmoothing = approval ? "auto" : "none";
      var html = "";
      for (var ri = 0; ri < rows.length; ri++) {
        var rr = rows[ri];
        var style2 = "display:block;font-size:" + fontPx(rr.size) + "px;line-height:" + bubbleLineH(rr.size) + "px";
        if (approval) style2 += ";overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        if (rr.color) style2 += ";color:" + rr.color;
        if (rr.bold) style2 += approval ? ";font-weight:600" : ";font-weight:700";
        html += '<span style="' + style2 + '">' + escapeHtml(rr.text) + "</span>";
      }
      bubbleTextEl.innerHTML = html;
    }
    function fmtMoney(value, currency) {
      if (value === null || value === void 0) return "--";
      var n = Number(value);
      if (!isFinite(n)) return "--";
      return (currency === "USD" ? "$" : "\xA5") + n.toFixed(2);
    }
    function hhmmss(ms) {
      var totalMinutes = Math.max(0, Math.round(ms / 6e4));
      var pad = function(n) {
        return String(n).padStart(2, "0");
      };
      var h = Math.floor(totalMinutes / 60);
      var m = totalMinutes % 60;
      return (h > 0 ? pad(h) + "\u65F6" : "") + pad(m) + "\u5206";
    }
    var PROVIDER_ALIAS = {
      deepseek: "\u5B98\u65B9",
      openai: "OpenAI",
      anthropic: "Claude",
      google: "Google",
      xai: "Grok"
    };
    function shortProvider(provider) {
      var p = String(provider || "").trim();
      if (!p) return "";
      var alias = PROVIDER_ALIAS[p.toLowerCase()];
      if (alias) return alias;
      return p.length > 8 ? p.slice(0, 8) : p;
    }
    function shortModel(model) {
      var m = String(model || "").trim();
      if (!m) return "";
      m = m.replace(/^deepseek-/i, "").replace(/-\d{8}$/, "");
      return m.length > 14 ? m.slice(0, 14) : m;
    }
    function sourceFootnote(sp) {
      var list = sp && sp.sources;
      if (!Array.isArray(list) || !list.length) return "";
      var parts = [];
      var shown = 0;
      var lastProvider = null;
      for (var i = 0; i < list.length && shown < 3; i++) {
        var rec = list[i];
        var cost = Number(rec.cost) || 0;
        if (cost <= 0) continue;
        var prov = shortProvider(rec.provider);
        var mdl = shortModel(rec.model);
        var label = "";
        if (prov && prov !== lastProvider) label = prov + (mdl ? " " + mdl : "");
        else label = mdl;
        if (!label) label = "\u672A\u77E5\u6E90";
        lastProvider = prov || lastProvider;
        parts.push(label + " " + fmtMoney(cost, "CNY"));
        shown++;
      }
      if (!parts.length) return "";
      var rest = list.length - shown;
      if (rest > 0) parts.push("+" + rest);
      return parts.join(" \xB7 ");
    }
    function withTimer(rows) {
      const view = deps.pomodoro?.snapshot();
      if (!view?.active) return rows;
      const row2 = { text: view.label + " " + view.text, size: BUBBLE_SIZE, color: view.phase === "focus" ? "#6555b8" : "#2f855a" };
      if (settings2.bubbleClock !== false) rows.splice(-1, 0, row2);
      else rows.push(row2);
      return rows;
    }
    function bubbleLines() {
      if (approval) {
        var workspace = approval.workspace === "default-workspace" ? "\u9ED8\u8BA4\u5DE5\u4F5C\u533A" : approval.workspace;
        return [
          { text: "\u6B63\u5728\u7B49\u5F85\u535A\u58EB\u5BA1\u6838" + (approvalCount > 1 ? "\uFF08" + approvalCount + " \u9879\uFF09" : ""), size: 22, bold: true },
          { text: [workspace, approval.session].filter(Boolean).join(" \xB7 "), size: 17, color: "#626b7a" },
          { text: summarizeApproval(approval), size: 19 }
        ];
      }
      if ((bubbleEventRows || bubbleEventText) && Date.now() < bubbleEventUntil) {
        if (bubbleEventRows) {
          return bubbleEventRows.map(function(r) {
            var tier = r.tier;
            var size2 = r.size;
            if (!size2) size2 = tier === "title" ? BUBBLE_SIZE + 6 : tier === "number" ? BUBBLE_SIZE_BIG : tier === "tag" ? BUBBLE_SIZE - 4 : BUBBLE_SIZE;
            return {
              text: r.text,
              size: size2,
              color: r.color || (tier === "tag" ? "#6b7280" : ""),
              bold: r.bold === void 0 ? tier === "title" || tier === "number" : !!r.bold
            };
          });
        }
        return [{ text: bubbleEventText, size: BUBBLE_SIZE }];
      }
      if (bubbleDialogText && Date.now() < bubbleDialogUntil) {
        var dialogRow = { text: bubbleDialogText, size: BUBBLE_SIZE, bold: false, color: "#c0392b" };
        if (settings2.bubbleClock !== false) {
          var clockRows = clockLines();
          if (clockRows.length) clockRows[clockRows.length - 1] = dialogRow;
          return withTimer(clockRows);
        }
        var info = infoLines();
        if (info.length && info[0].bold && info[0].size >= BUBBLE_SIZE_MID) {
          info[0] = { text: "\u4F59\u989D " + info[0].text, size: info[0].size, bold: info[0].bold };
        }
        return withTimer(info).concat([dialogRow]);
      }
      return withTimer(settings2.bubbleClock !== false ? clockLines() : infoLines());
    }
    function clockLines() {
      var info = clockInfo(/* @__PURE__ */ new Date(), deps.offwork ? deps.offwork() : "", settings2.workSchedule);
      if (!bubbleQuote || settings2.workSchedule?.enabled && info.off && bubbleQuote.includes("\u4E0B\u73ED")) bubbleQuote = nextQuote();
      return [
        { text: info.time, size: BUBBLE_SIZE_BIG, bold: true },
        { text: info.date, size: BUBBLE_SIZE },
        { text: info.countdown, size: BUBBLE_SIZE, color: info.off ? "#2f855a" : "#6b7280" },
        { text: bubbleQuote, size: BUBBLE_SIZE, color: "#c0392b" }
      ];
    }
    function infoLines() {
      var rows = [];
      var s = getState();
      var b = s && s.balance;
      if (b && b.ok) {
        var amountText = fmtMoney(b.total, b.currency);
        var amountSize = measureText(amountText, BUBBLE_SIZE_BIG) > bubblePx(BUBBLE_MAX_W) ? BUBBLE_SIZE_MID : BUBBLE_SIZE_BIG;
        rows.push({ text: amountText, size: amountSize, bold: true });
        var hint = "";
        if (b.low) hint = "\u8981\u82B1\u5149\u4E86\u54E6\uFF01";
        if (b.stale) hint = (hint ? hint + " " : "") + "\u672A\u5237\u65B0";
        if (hint) rows.push({ text: hint, size: BUBBLE_SIZE, color: "#c0392b" });
      } else if (b && b.signedOut) {
        rows.push({ text: "\u535A\u58EB\u8FD8\u6CA1\u6709\u767B\u5F55CLSR\u54E6", size: BUBBLE_SIZE });
      } else {
        rows.push({ text: "\u55EF\u2026\u2026\u4F59\u989D\u6570\u636E\u8FD8\u6CA1\u540C\u6B65", size: BUBBLE_SIZE });
      }
      if (s) {
        var sp = s.spend;
        if (sp) {
          var parts = ["\u4ECA\u5929\u82B1\u6389 " + fmtMoney(sp.today, "CNY")];
          if (Number(sp.turnAmount) > 0) parts.push("\u672C\u8F6E " + fmtMoney(sp.turnAmount, "CNY"));
          rows.push({ text: parts.join(" \xB7 "), size: BUBBLE_SIZE });
          var foot = sourceFootnote(sp);
          if (foot) rows.push({ text: foot, size: BUBBLE_SIZE, color: "#6b7280" });
        }
        var peak = s.period === "peak";
        var left = s.periodNextChangeAt ? Math.max(0, s.periodNextChangeAt - Date.now()) : null;
        rows.push({
          text: (peak ? "\u5CF0\u65F6" : "\u8C37\u65F6") + (left !== null ? " \u8DDD" + (peak ? "\u8C37\u65F6" : "\u5CF0\u65F6") + " " + hhmmss(left) : ""),
          size: BUBBLE_SIZE,
          color: peak ? "#c0392b" : "#2f855a"
        });
      }
      return rows;
    }
    function placeBubble() {
      if (!bubbleEl || !pet.pos) return { tailCenter: bubbleW / 2, below: false };
      var s = size();
      var centerX = pet.pos.x + s.w / 2;
      var ratio = centerX < window.innerWidth / 2 ? 0.32 : 0.68;
      var left = Math.round(centerX - bubbleW * ratio);
      left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - bubbleW - 8));
      var aboveEdge = pet.pos.y - (deps.plateHeight?.("top") || 0);
      var belowTop = Math.round(pet.pos.y + s.h + 2 + (deps.plateHeight?.("bottom") || 0));
      var top = Math.round(aboveEdge - bubbleH - 2);
      var below = top < 8 && window.innerHeight - belowTop > aboveEdge;
      if (below) top = belowTop;
      top = Math.min(Math.max(8, top), Math.max(8, window.innerHeight - bubbleH - 8));
      bubbleEl.style.left = left + "px";
      bubbleEl.style.top = top + "px";
      bubbleEl.style.transformOrigin = below ? "center top" : "center bottom";
      var tw = bubblePx(TAIL_W);
      var tailCenter = Math.min(
        Math.max(tw / 2 + 8, centerX - left),
        Math.max(tw / 2 + 8, bubbleW - tw / 2 - 8)
      );
      return { tailCenter, below };
    }
    function refreshBubble() {
      if (!pet.pos) return;
      ensureBubble();
      if (alarm && !approval) return renderAlarm();
      bubbleTextEl.style.display = bubbleSvg.style.display = "";
      var lines = bubbleLines();
      renderBubble(lines, 0, false);
      var pos = placeBubble();
      renderBubble(lines, pos.tailCenter, pos.below);
      placeBubble();
    }
    var bubbleFollowRaf = 0;
    function followBubble() {
      if (!bubbleShown || !bubbleEl || !pet.pos) return;
      if (bubbleFollowRaf) return;
      bubbleFollowRaf = requestAnimationFrame(function() {
        bubbleFollowRaf = 0;
        if (!bubbleShown || !bubbleEl || !pet.pos) return;
        var pos = placeBubble();
        if (alarm && !approval) return;
        if (pos.tailCenter !== bubbleTailCenter || pos.below !== bubbleTailUp) {
          bubbleTailCenter = pos.tailCenter;
          bubbleTailUp = !!pos.below;
          drawBubbleFrame();
        }
      });
    }
    var bubbleShown = false;
    function popBubbleIn() {
      if (!bubbleEl) return;
      bubbleEl.style.opacity = "1";
      try {
        bubbleEl.getAnimations().forEach(function(a) {
          a.cancel();
        });
      } catch (err) {
      }
      try {
        bubbleEl.animate([
          { opacity: 0, transform: "scale(.62,.7) translateY(10px)" },
          { opacity: 1, transform: "scale(1.06,1.03) translateY(-2px)", offset: 0.62 },
          { opacity: 1, transform: "scale(.98,1.01) translateY(1px)", offset: 0.8 },
          { opacity: 1, transform: "scale(1,1) translateY(0)" }
        ], { duration: 320, easing: "cubic-bezier(.22,1.5,.36,1)", fill: "forwards" });
      } catch (err) {
      }
    }
    function popBubbleOut() {
      if (!bubbleEl) return;
      try {
        bubbleEl.getAnimations().forEach(function(a) {
          a.cancel();
        });
        bubbleEl.animate([
          { opacity: 1, transform: "scale(1,1)" },
          { opacity: 0, transform: "scale(.92,.94) translateY(4px)" }
        ], { duration: 180, easing: "ease-in", fill: "forwards" });
      } catch (err) {
      }
      bubbleEl.style.opacity = "0";
    }
    function textOf(content) {
      if (Array.isArray(content)) {
        return content.map(function(row2) {
          return row2 && row2.text ? row2.text : "";
        }).join("");
      }
      if (content && typeof content === "object" && content.text) return content.text;
      return typeof content === "string" ? content : "";
    }
    function textLength(content) {
      return Array.from(textOf(content).replace(/\s/g, "")).length;
    }
    function eventDuration(content, explicitMs) {
      if (explicitMs !== void 0 && explicitMs !== null) return explicitMs;
      var voiceMs = deps.voiceDuration ? deps.voiceDuration(textOf(content)) : 0;
      if (voiceMs > 0) return Math.max(BUBBLE_MIN_MS, voiceMs + 2e3);
      var chars = textLength(content);
      var byChars = chars > 0 ? chars * BUBBLE_CHAR_MS : 0;
      return Math.max(BUBBLE_MIN_MS, byChars);
    }
    function showBubble(eventText, eventMs) {
      if (!settings2.bubble || approval || alarm) return;
      ensureFont();
      var wasVisible = bubbleShown;
      bubbleDialogText = "";
      bubbleDialogUntil = 0;
      bubbleQuote = nextQuote();
      var ms = eventDuration(eventText, eventMs);
      if (Array.isArray(eventText)) {
        bubbleEventRows = eventText;
        bubbleEventText = "";
        bubbleEventUntil = Date.now() + ms;
        bubbleMode = "event";
      } else if (eventText) {
        bubbleEventText = eventText;
        bubbleEventRows = null;
        bubbleEventUntil = Date.now() + ms;
        bubbleMode = "event";
      } else {
        bubbleEventRows = null;
        bubbleMode = "info";
      }
      refreshBubble();
      bubbleShown = true;
      if (!wasVisible || eventText) popBubbleIn();
      else bubbleEl.style.opacity = "1";
      clearTimeout(bubbleHideTimer);
      var hideIn = bubbleMode === "event" ? Math.max(700, bubbleEventUntil - Date.now()) : BUBBLE_HIDE_MS;
      bubbleHideTimer = setTimeout(function() {
        bubbleShown = false;
        popBubbleOut();
        if (bubbleTickTimer) {
          clearInterval(bubbleTickTimer);
          bubbleTickTimer = 0;
        }
      }, hideIn);
      if (!bubbleTickTimer) {
        bubbleTickTimer = setInterval(function() {
          if (!bubbleShown) {
            clearInterval(bubbleTickTimer);
            bubbleTickTimer = 0;
            return;
          }
          if (bubbleMode === "event" && Date.now() > bubbleEventUntil) {
            bubbleShown = false;
            popBubbleOut();
            clearInterval(bubbleTickTimer);
            bubbleTickTimer = 0;
            return;
          }
          refreshBubble();
        }, 1e3);
      }
    }
    function showDialog(text, eventMs) {
      if (!settings2.bubble || !text || approval || alarm) return;
      ensureFont();
      var wasVisible = bubbleShown;
      bubbleEventRows = null;
      bubbleEventText = "";
      bubbleDialogText = String(text);
      bubbleDialogUntil = Date.now() + eventDuration(text, eventMs);
      bubbleMode = "dialog";
      refreshBubble();
      bubbleShown = true;
      if (!wasVisible) popBubbleIn();
      else bubbleEl.style.opacity = "1";
      clearTimeout(bubbleHideTimer);
      var hideIn = Math.max(1200, bubbleDialogUntil - Date.now());
      bubbleHideTimer = setTimeout(function() {
        bubbleShown = false;
        popBubbleOut();
        if (bubbleTickTimer) {
          clearInterval(bubbleTickTimer);
          bubbleTickTimer = 0;
        }
      }, hideIn);
      if (!bubbleTickTimer) {
        bubbleTickTimer = setInterval(function() {
          if (!bubbleShown) {
            clearInterval(bubbleTickTimer);
            bubbleTickTimer = 0;
            return;
          }
          if (bubbleMode === "dialog" && Date.now() > bubbleDialogUntil) {
            bubbleShown = false;
            popBubbleOut();
            clearInterval(bubbleTickTimer);
            bubbleTickTimer = 0;
            return;
          }
          refreshBubble();
        }, 1e3);
      }
    }
    function extendDuration(ms) {
      var extra = Number(ms);
      if (!bubbleShown || !isFinite(extra) || extra <= 0) return;
      var until2;
      if (bubbleMode === "event") {
        bubbleEventUntil = Math.max(bubbleEventUntil, Date.now() + extra);
        until2 = bubbleEventUntil;
      } else if (bubbleMode === "dialog") {
        bubbleDialogUntil = Math.max(bubbleDialogUntil, Date.now() + extra);
        until2 = bubbleDialogUntil;
      } else {
        return;
      }
      clearTimeout(bubbleHideTimer);
      bubbleHideTimer = setTimeout(function() {
        bubbleShown = false;
        popBubbleOut();
        if (bubbleTickTimer) {
          clearInterval(bubbleTickTimer);
          bubbleTickTimer = 0;
        }
      }, Math.max(700, until2 - Date.now()));
    }
    function showApproval(request2, count) {
      if (!request2 || !settings2.bubble) {
        if (approval) {
          hideBubble();
          presentAlarm();
        }
        return;
      }
      var changed = !approval || approval.id !== request2.id;
      if (!changed && approvalCount === count) return;
      if (changed) {
        clearTimeout(alarmTimeout);
        hideBubble();
      }
      approval = request2;
      approvalCount = count;
      bubbleMode = "approval";
      refreshBubble();
      bubbleShown = true;
      if (changed) popBubbleIn();
    }
    function dispose() {
      dismissAlarm();
      hideBubble();
      if (bubbleFollowRaf) {
        cancelAnimationFrame(bubbleFollowRaf);
        bubbleFollowRaf = 0;
      }
      if (bubbleHideTimer) {
        clearTimeout(bubbleHideTimer);
        bubbleHideTimer = 0;
      }
      if (bubbleTickTimer) {
        clearInterval(bubbleTickTimer);
        bubbleTickTimer = 0;
      }
      if (bubbleEl && bubbleEl.parentNode) bubbleEl.parentNode.removeChild(bubbleEl);
      bubbleEl = null;
      bubbleTextEl = null;
      bubbleTailEl = null;
      bubbleSvg = null;
    }
    function setOffwork() {
      bubbleQuote = nextQuote();
      if (bubbleShown) refreshBubble();
    }
    function hideNormal() {
      if (alarm && !approval) return;
      hideBubble();
      presentAlarm();
    }
    return { alarm: showAlarm, dismissAlarm, show: showBubble, dialog: showDialog, approval: showApproval, setOffwork, extend: extendDuration, refresh: refreshBubble, follow: followBubble, hide: hideNormal, dispose, isShown: function() {
      return bubbleShown;
    } };
  }

  // assets/src/ui/sticker.js
  function createSticker(deps) {
    var getState = deps.getState;
    var settings2 = deps.settings;
    var size = deps.size;
    var pet = deps.pet;
    var STICKER_BASE_W = 40;
    var STICKER_H = 24;
    var STICKER_SCALE = 3;
    var stickerEl = null;
    var stickerCanvas = null;
    var stickerReady = false;
    var stickerW = 120;
    var stickerH = 72;
    function drawSticker() {
      var LOG_H = STICKER_H;
      var S = STICKER_SCALE * 2;
      var cv = stickerCanvas;
      var ctx = cv.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = "12px ArkPixel12, monospace";
      var tw = 0;
      try {
        tw = ctx.measureText("-99%").width;
      } catch (err) {
        tw = 30;
      }
      var LOG_W = Math.max(STICKER_BASE_W, Math.ceil(tw) + 14);
      stickerW = LOG_W * STICKER_SCALE;
      stickerH = LOG_H * STICKER_SCALE;
      cv.width = LOG_W * S;
      cv.height = LOG_H * S;
      cv.style.width = stickerW + "px";
      cv.style.height = stickerH + "px";
      if (stickerEl) {
        stickerEl.style.width = stickerW + "px";
        stickerEl.style.height = stickerH + "px";
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.scale(S, S);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "#3f6a12";
      ctx.fillRect(0, 0, LOG_W, LOG_H);
      ctx.fillStyle = "rgba(0,0,0,.22)";
      for (var y = 0; y < LOG_H; y += 2) ctx.fillRect(0, y, LOG_W, 1);
      ctx.fillStyle = "rgba(255,255,255,.10)";
      ctx.fillRect(0, 0, LOG_W, 1);
      ctx.strokeStyle = "#2a4506";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, LOG_W - 1, LOG_H - 1);
      ctx.strokeStyle = "rgba(182,242,74,.28)";
      ctx.strokeRect(1.5, 1.5, LOG_W - 3, LOG_H - 3);
      ctx.fillStyle = "#b6f24a";
      ctx.font = "12px ArkPixel12, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("-99%", LOG_W / 2, LOG_H / 2 + 0.5);
      ctx.fillStyle = "rgba(182,242,74,.5)";
      ctx.fillRect(6, LOG_H - 4, LOG_W - 12, 1);
    }
    function ensureSticker() {
      if (stickerEl) return;
      stickerCanvas = document.createElement("canvas");
      stickerEl = document.createElement("div");
      stickerEl.id = "dsh-closure-pet-sticker";
      stickerEl.style.cssText = [
        "position:fixed",
        "z-index:2147482000",
        "pointer-events:none",
        "display:none",
        "will-change:transform,opacity",
        "image-rendering:pixelated"
      ].join(";");
      stickerCanvas.style.cssText = "display:block;image-rendering:pixelated";
      stickerEl.appendChild(stickerCanvas);
      document.body.appendChild(stickerEl);
    }
    function showValleySticker() {
      var s = getState();
      if (!s || s.period !== "valley") return;
      if (!settings2.bubble) return;
      ensureSticker();
      if (!stickerReady) {
        try {
          document.fonts.load("12px ArkPixel12").then(function() {
            drawSticker();
            stickerReady = true;
          }).catch(function() {
            drawSticker();
            stickerReady = true;
          });
        } catch (err) {
          drawSticker();
          stickerReady = true;
        }
        drawSticker();
        stickerReady = true;
      }
      var petSize = size();
      var cx = pet.pos.x + petSize.w / 2;
      var leftOfPet = cx > window.innerWidth / 2;
      var left = leftOfPet ? Math.round(cx - stickerW - 8) : Math.round(cx + 8);
      left = Math.min(Math.max(8, left), window.innerWidth - stickerW - 8);
      var top = Math.round(pet.pos.y + petSize.h * 0.18);
      top = Math.min(Math.max(8, top), window.innerHeight - stickerH - 8);
      stickerEl.style.left = left + "px";
      stickerEl.style.top = top + "px";
      stickerEl.style.display = "block";
      try {
        stickerEl.getAnimations().forEach(function(a) {
          a.cancel();
        });
        stickerEl.animate([
          { opacity: 0, transform: "translateY(26px) scale(.94)", easing: "cubic-bezier(.18,.89,.32,1)" },
          { opacity: 1, transform: "translateY(6px) scale(1)", offset: 0.18, easing: "cubic-bezier(.25,.8,.35,1)" },
          { opacity: 1, transform: "translateY(-14px) scale(1.02)", offset: 0.52, easing: "cubic-bezier(.4,0,.7,.5)" },
          { opacity: 0, transform: "translateY(-42px) scale(1.04)", offset: 1 }
        ], { duration: 1e3, easing: "linear", fill: "forwards" }).onfinish = function() {
          if (stickerEl) stickerEl.style.display = "none";
        };
      } catch (err) {
        stickerEl.style.opacity = "1";
        setTimeout(function() {
          if (stickerEl) stickerEl.style.display = "none";
        }, 1e3);
      }
    }
    function dispose() {
      if (stickerEl && stickerEl.parentNode) stickerEl.parentNode.removeChild(stickerEl);
      stickerEl = null;
      stickerCanvas = null;
      stickerReady = false;
    }
    return { show: showValleySticker, dispose };
  }

  // assets/src/ui/time-plate.js
  function scheduleReadout(settings2, date) {
    const info = clockInfo(date, settings2.offwork, settings2.workSchedule);
    if (!info.target) return { label: "\u4ECA\u65E5\u65E5\u7A0B", target: "", text: info.offwork ? "\u5DF2\u4E0B\u73ED" : "\u4F11\u606F\u65E5" };
    const seconds = info.remaining * 60 - date.getSeconds();
    return {
      label: info.label,
      target: info.target,
      text: [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad2).join(":")
    };
  }
  var markup = `
<style>
.cl-timers {
  --mint:#71e6d3; --coral:#ff929c; --ink:#f9f5ff; --sub:#cbbadd; --line:#ffffff25;
  display:flex; flex-wrap:wrap; width:238px; max-width:100%; min-width:100%;
  font:11px/14px "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;
  color:var(--ink); font-variant-numeric:tabular-nums;
}
[data-cl-pet-plate-scheme=light] .cl-timers {
  --mint:#00776a; --coral:#bd3651; --ink:#291f3d; --sub:#716682; --line:#612f8f29;
}
.cl-timers[data-solo] { width:130px }
.cl-timers .ct-part {
  flex:1 0 106px; box-sizing:border-box; position:relative; padding:7px 10px 6px;
  display:grid; align-content:center; gap:2px; min-width:0; color:var(--mint)
}
.cl-timers .ct-focus { color:var(--coral) }
.cl-timers .ct-focus[data-break] { color:var(--mint) }
.cl-timers .ct-part[hidden] { display:none }
.cl-timers:not([data-solo]) .ct-focus::before {
  content:""; position:absolute; left:0; top:9px; bottom:9px; width:1px; background:var(--line)
}
.cl-timers .ct-label { display:flex; align-items:center; gap:4px; font-weight:600; white-space:nowrap }
.cl-timers .ct-label[data-long] { font-size:10px; gap:2px }
.cl-timers .ct-label svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round }
.cl-timers .ct-target { margin-left:auto; font-size:10px; font-weight:500; color:var(--sub) }
.cl-timers .ct-value { font:600 18px/21px "Cascadia Mono",Consolas,monospace; color:var(--ink); white-space:nowrap }
.cl-timers .ct-value[data-rest] { font:600 14px/21px "Microsoft YaHei UI",system-ui,sans-serif }
.cl-timers .ct-control {
  position:absolute; top:50%; right:9px; transform:translateY(-50%); cursor:pointer; pointer-events:auto;
  padding:2px; border:0; border-radius:50%; width:27px; height:27px; box-sizing:border-box; color:inherit;
  background:conic-gradient(currentColor var(--progress),var(--line) 0); display:grid; place-items:stretch
}
.cl-timers .ct-control:hover { filter:brightness(1.18) }
.cl-timers .ct-control:focus-visible { outline:2px solid currentColor; outline-offset:1px }
.cl-timers .ct-control span { background:var(--surface); border-radius:50%; display:grid; place-items:center }
.cl-timers .ct-control span::after {
  content:""; width:0; height:0; margin-left:2px; border:5px solid transparent; border-left:8px solid currentColor; border-right:0
}
.cl-timers .ct-control[data-running] span::after {
  width:3px; height:9px; margin:0; border:0; border-inline:3px solid currentColor; box-sizing:content-box
}
</style>
<div class="ct-part ct-schedule">
  <div class="ct-label">
    <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M8 4v4l3 1.5"/></svg>
    <span></span><span class="ct-target"></span>
  </div>
  <div class="ct-value"></div>
</div>
<div class="ct-part ct-focus">
  <div class="ct-label">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 5C2 2 0 8 3 12c2 3 8 3 10 0 3-4 1-10-5-7ZM8 5V1m0 4L5 2m3 3 3-3"/></svg>
    <span></span>
  </div>
  <div class="ct-value"></div>
  <button type="button" class="ct-control"><span></span></button>
</div>`;
  function createTimePlate(parent, toggle) {
    const el2 = document.createElement("div");
    el2.className = "cl-timers";
    el2.innerHTML = markup;
    parent.prepend(el2);
    const schedule = el2.querySelector(".ct-schedule");
    const focus = el2.querySelector(".ct-focus");
    const label = schedule.querySelector(".ct-label span");
    const target = schedule.querySelector(".ct-target");
    const value = schedule.querySelector(".ct-value");
    const phase = focus.querySelector(".ct-label span");
    const digits = focus.querySelector(".ct-value");
    const control = focus.querySelector("button");
    control.addEventListener("click", toggle);
    function updateSchedule(settings2) {
      const view = scheduleReadout(settings2, /* @__PURE__ */ new Date());
      if (label.textContent !== view.label) {
        label.textContent = view.label;
        label.parentNode.toggleAttribute("data-long", view.label.length > 4);
      }
      if (target.textContent !== view.target) target.textContent = view.target;
      if (value.textContent !== view.text) value.textContent = view.text;
      value.toggleAttribute("data-rest", !view.target);
    }
    function updateTimer(view) {
      if (focus.hidden || !view) return;
      const name = view.active ? view.label : "\u756A\u8304\u949F";
      const action = view.running ? "\u6682\u505C" : view.active ? "\u7EE7\u7EED" : "\u5F00\u59CB\u4E13\u6CE8";
      if (phase.textContent !== name) phase.textContent = name;
      if (digits.textContent !== view.text) digits.textContent = view.text;
      focus.toggleAttribute("data-break", view.phase !== "focus");
      control.toggleAttribute("data-running", view.running);
      control.style.setProperty("--progress", view.progress * 100 + "%");
      if (control.title !== action) {
        control.title = action;
        control.setAttribute("aria-label", "\u756A\u8304\u949F \xB7 " + action);
      }
    }
    function sync(settings2, timer, surface, hardware) {
      schedule.hidden = !settings2.schedulePlate;
      focus.hidden = !settings2.pomodoroPlate;
      el2.style.display = schedule.hidden && focus.hidden ? "none" : "flex";
      el2.style.setProperty("--surface", surface);
      el2.style.borderBottom = hardware ? "1px solid var(--line)" : "";
      el2.toggleAttribute("data-solo", schedule.hidden || focus.hidden);
      if (!schedule.hidden) updateSchedule(settings2);
      if (!focus.hidden) updateTimer(timer.snapshot());
    }
    return { sync, updateSchedule, updateTimer };
  }

  // assets/src/ui/plate.js
  var POLL_MS = 2e3;
  var FETCH_TIMEOUT_MS = 2500;
  var GAP = 8;
  var CHAMFER = 5;
  var PALETTES = {
    dark: {
      surface: "#24112f",
      border: "#7a3fa0",
      drop: "#0b0610",
      text: "#f4e7c3",
      cpu: "#b98cff",
      gpu: "#ff6b7a",
      mem: "#ffd166",
      ok: "#7ee787",
      warn: "#ffd166",
      error: "#ff5d73",
      idle: "#8e7aa6"
    },
    light: {
      surface: "#ffffff",
      border: "#a77bd0",
      drop: "#d9c2f0",
      text: "#2d1b3d",
      cpu: "#6d3b9e",
      gpu: "#b23a48",
      mem: "#8a6400",
      ok: "#2f8f5b",
      warn: "#b7791f",
      error: "#b23a48",
      idle: "#9a86b8"
    }
  };
  function detectScheme() {
    try {
      var root = document.documentElement;
      var scheme = normalizeScheme(root.style && root.style.colorScheme);
      if (scheme) return scheme;
      scheme = normalizeScheme(root.getAttribute("data-theme") || root.getAttribute("data-color-scheme"));
      if (scheme) return scheme;
      try {
        scheme = normalizeScheme(window.getComputedStyle(root).colorScheme);
        if (scheme) return scheme;
      } catch (err) {
      }
      if (root.classList) {
        if (root.classList.contains("dark")) return "dark";
        if (root.classList.contains("light")) return "light";
      }
      if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    } catch (err) {
    }
    return "light";
  }
  function createPlate(deps) {
    var settings2 = deps.settings;
    var pet = deps.pet;
    var size = deps.size;
    var host = deps.host;
    var container = deps.container;
    var el2 = null;
    var boxEl = null;
    var surface = null;
    var timePlate = null;
    var clockTimer = 0;
    var above = false;
    var rowEl = null;
    var segNodes = {};
    var timer = 0;
    var running = false;
    var inflight = null;
    var lastSample = null;
    var lastError = null;
    var lastPos = null;
    var theme = detectScheme();
    var palette = PALETTES[theme];
    var mediaQuery = null;
    var themeObserver = null;
    function createSeg() {
      var wrap = document.createElement("span");
      wrap.style.cssText = "display:inline-flex;flex:0 0 auto;max-width:100%;align-items:center;gap:" + PLATE_SEGMENT_GAP + "px";
      var dot = document.createElement("span");
      dot.style.cssText = [
        "display:inline-block",
        "width:" + PLATE_DOT_SIZE + "px",
        "height:" + PLATE_DOT_SIZE + "px",
        "flex:0 0 auto",
        "background:" + palette.idle
      ].join(";");
      var text = document.createElement("span");
      text.style.cssText = "color:" + palette.text + ";min-width:0;overflow-wrap:anywhere";
      wrap.appendChild(dot);
      wrap.appendChild(text);
      return { wrap, dot, text };
    }
    function ensure() {
      if (el2) return;
      el2 = document.createElement("div");
      el2.id = "dsh-closure-pet-plate";
      el2.setAttribute("data-cl-pet-plate", "");
      el2.setAttribute("role", "group");
      el2.setAttribute("aria-label", "\u684C\u5BA0\u6302\u724C");
      el2.setAttribute("data-cl-pet-plate-scheme", theme);
      el2.style.cssText = [
        "position:fixed",
        "left:0",
        "top:0",
        "display:none",
        "z-index:2147482001",
        "pointer-events:none",
        "user-select:none",
        "width:max-content",
        "max-width:min(" + PLATE_MAX_ROW_WIDTH + "px,calc(100vw - 16px))",
        'font-family:ui-monospace,"Cascadia Mono",Consolas,"Microsoft YaHei UI",monospace',
        "font-size:" + PLATE_FONT_SIZE + "px",
        "line-height:" + PLATE_LINE_HEIGHT + "px",
        "font-variant-numeric:tabular-nums",
        "letter-spacing:0",
        "image-rendering:pixelated"
      ].join(";");
      boxEl = document.createElement("div");
      boxEl.style.cssText = [
        "padding:2px",
        "border-radius:0",
        "clip-path:polygon(" + CHAMFER + "px 0,calc(100% - " + CHAMFER + "px) 0,100% " + CHAMFER + "px,100% calc(100% - " + CHAMFER + "px),calc(100% - " + CHAMFER + "px) 100%," + CHAMFER + "px 100%,0 calc(100% - " + CHAMFER + "px),0 " + CHAMFER + "px)"
      ].join(";");
      surface = document.createElement("div");
      surface.style.cssText = "clip-path:polygon(3px 0,calc(100% - 3px) 0,100% 3px,100% calc(100% - 3px),calc(100% - 3px) 100%,3px 100%,0 calc(100% - 3px),0 3px)";
      boxEl.appendChild(surface);
      rowEl = document.createElement("div");
      rowEl.style.cssText = [
        "display:flex",
        "flex-wrap:wrap",
        "align-items:center",
        "column-gap:" + PLATE_GROUP_GAP + "px",
        "row-gap:0px",
        "padding:" + PLATE_PADDING_Y + "px " + PLATE_PADDING_X + "px"
      ].join(";");
      surface.appendChild(rowEl);
      el2.appendChild(boxEl);
      (container || document.body).appendChild(el2);
      applyPalette();
    }
    function applyPalette() {
      if (!el2) return;
      el2.setAttribute("data-cl-pet-plate-scheme", theme);
      el2.style.filter = "drop-shadow(4px 4px 0 " + palette.drop + ")";
      el2.style.color = palette.text;
      if (boxEl) boxEl.style.background = palette.border;
      if (surface) surface.style.background = palette.surface;
    }
    function syncTheme() {
      var next = detectScheme();
      if (next === theme) return;
      theme = next;
      palette = PALETTES[theme];
      applyPalette();
      if (isVisible() && el2?.style.display === "block") render(lastSample);
    }
    function render(sample) {
      if (!el2) return;
      var segments = shouldPoll() ? buildSegments(sample, settings2.plateMetrics) : [];
      var hasTime = settings2.schedulePlate || settings2.pomodoroPlate;
      if (hasTime && !timePlate) {
        timePlate = createTimePlate(surface, deps.togglePomodoro);
      }
      if (timePlate) timePlate.sync(settings2, deps.pomodoro, palette.surface, segments.length > 0);
      rowEl.style.display = segments.length ? "flex" : "none";
      rowEl.style.justifyContent = hasTime ? "center" : "";
      el2.style.display = hasTime || segments.length ? "block" : "none";
      var seen = {};
      for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        seen[seg.key] = true;
        var node = segNodes[seg.key];
        if (!node) {
          node = createSeg();
          segNodes[seg.key] = node;
          rowEl.appendChild(node.wrap);
        }
        if (rowEl.childNodes[i] !== node.wrap) rowEl.insertBefore(node.wrap, rowEl.childNodes[i] || null);
        node.dot.style.background = palette[seg.level] || palette.idle;
        node.text.style.color = palette[seg.tone] || palette.text;
        node.text.textContent = seg.text;
      }
      Object.keys(segNodes).forEach(function(key) {
        if (seen[key]) return;
        var stale = segNodes[key];
        if (stale.wrap.parentNode) stale.wrap.parentNode.removeChild(stale.wrap);
        delete segNodes[key];
      });
      refreshPosition();
    }
    function verticalClearance() {
      if (settings2.platePositionLocked !== true || !el2 || el2.style.display !== "block") return 0;
      return el2.offsetHeight ? el2.offsetHeight + GAP : 0;
    }
    function occupiedHeight(side) {
      if (!el2 || el2.style.display !== "block" || side === "top" !== above) return 0;
      return el2.offsetHeight + GAP + 6;
    }
    function refreshPosition() {
      if (verticalClearance()) deps.constrainPet();
      position();
    }
    function position() {
      if (!el2 || !pet.pos || !size) return;
      var s = size();
      var w = el2.offsetWidth || 0;
      var h = el2.offsetHeight || 0;
      if (!w || !h) return;
      var wantsTop = settings2.platePosition === "top";
      var left = pet.pos.x + s.w / 2 - w / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      var top = wantsTop ? -h - GAP : s.h + GAP;
      if (el2.parentNode === host) {
        left -= Math.round(pet.pos.x);
      } else {
        top += pet.pos.y;
        if (wantsTop && top < 8) top = pet.pos.y + s.h + GAP;
        if (!wantsTop && top + h > window.innerHeight - 8) top = pet.pos.y - h - GAP;
        top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
      }
      above = el2.parentNode === host ? wantsTop : top < pet.pos.y;
      var next = { left: Math.round(left), top: Math.round(top) };
      if (lastPos && lastPos.left === next.left && lastPos.top === next.top) return;
      lastPos = next;
      el2.style.left = next.left + "px";
      el2.style.top = next.top + "px";
    }
    function isVisible() {
      if (!running) return false;
      if (document.hidden) return false;
      try {
        if (document.documentElement.hasAttribute("data-dsh-idle-crt")) return false;
      } catch (err) {
      }
      return true;
    }
    function shouldPoll() {
      return settings2.plate === true && settings2.plateMetrics?.length !== 0 && isVisible();
    }
    function show() {
      ensure();
      var locked = settings2.platePositionLocked === true;
      var parent = locked ? host : container || document.body;
      if (el2.parentNode !== parent) {
        parent.appendChild(el2);
        el2.style.position = locked ? "absolute" : "fixed";
        lastPos = null;
      }
      render(lastSample);
    }
    function hide() {
      if (!el2) return;
      el2.style.display = "none";
      lastPos = null;
    }
    function abortInflight() {
      if (inflight) {
        try {
          inflight.controller?.abort();
        } catch (err) {
        }
        inflight = null;
      }
    }
    function stopTimer() {
      if (timer) {
        clearInterval(timer);
        timer = 0;
      }
      if (clockTimer) {
        clearInterval(clockTimer);
        clockTimer = 0;
      }
    }
    function readSample() {
      if (inflight) return inflight.promise;
      var controller = typeof AbortController === "function" ? new AbortController() : null;
      var request2 = { controller, promise: null };
      inflight = request2;
      var timeout = controller ? setTimeout(function() {
        try {
          controller.abort();
        } catch (err) {
        }
      }, FETCH_TIMEOUT_MS) : 0;
      request2.promise = async function() {
        try {
          var res = await fetch(HARDWARE_PATH, { cache: "no-store", signal: controller?.signal });
          if (!res || !res.ok) throw new Error("HTTP " + (res && res.status || 0));
          var data = await res.json();
          if (!data || data.ok !== true) throw new Error("bad payload");
          if (inflight !== request2) return null;
          lastSample = data;
          lastError = null;
          if (shouldPoll()) render(data);
          deps.onSample?.(data);
          return data;
        } catch (err) {
          if (inflight === request2) lastError = String(err && err.message || err);
          return null;
        } finally {
          if (timeout) clearTimeout(timeout);
          if (inflight === request2) inflight = null;
        }
      }();
      return request2.promise;
    }
    function poll() {
      if (shouldPoll()) readSample();
    }
    function sync() {
      const hardware = shouldPoll();
      if (!isVisible() || !(hardware || settings2.schedulePlate || settings2.pomodoroPlate)) {
        abortInflight();
        stopTimer();
        hide();
        return;
      }
      show();
      if (settings2.schedulePlate && !clockTimer) {
        clockTimer = setInterval(() => timePlate.updateSchedule(settings2), 1e3);
      } else if (!settings2.schedulePlate && clockTimer) {
        clearInterval(clockTimer);
        clockTimer = 0;
      }
      if (!hardware) {
        abortInflight();
        clearInterval(timer);
        timer = 0;
      } else if (!timer) {
        timer = setInterval(poll, POLL_MS);
        poll();
      }
    }
    function watchTheme() {
      if (!mediaQuery) {
        try {
          mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
          if (mediaQuery.addEventListener) mediaQuery.addEventListener("change", syncTheme);
          else if (mediaQuery.addListener) mediaQuery.addListener(syncTheme);
        } catch (err) {
          mediaQuery = null;
        }
      }
      if (!themeObserver) {
        try {
          themeObserver = new MutationObserver(function(changes) {
            if (changes.some((change) => change.attributeName === "data-dsh-idle-crt")) sync();
            syncTheme();
          });
          themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["style", "class", "data-theme", "data-color-scheme", "data-ds-theme-source", "data-dsh-idle-crt"]
          });
        } catch (err) {
          themeObserver = null;
        }
      }
    }
    function unwatchTheme() {
      try {
        if (mediaQuery) {
          if (mediaQuery.removeEventListener) mediaQuery.removeEventListener("change", syncTheme);
          else if (mediaQuery.removeListener) mediaQuery.removeListener(syncTheme);
        }
      } catch (err) {
      }
      mediaQuery = null;
      try {
        if (themeObserver) themeObserver.disconnect();
      } catch (err) {
      }
      themeObserver = null;
    }
    function start() {
      running = true;
      watchTheme();
      syncTheme();
      sync();
    }
    function pause() {
      running = false;
      abortInflight();
      stopTimer();
      hide();
    }
    function resume() {
      running = true;
      watchTheme();
      syncTheme();
      sync();
    }
    function follow() {
      if (el2 && el2.style.display === "block") position();
    }
    function applySettings() {
      if (running) sync();
    }
    function dispose() {
      abortInflight();
      stopTimer();
      unwatchTheme();
      running = false;
      if (el2 && el2.parentNode) el2.parentNode.removeChild(el2);
      el2 = null;
      boxEl = null;
      surface = null;
      timePlate = null;
      rowEl = null;
      segNodes = {};
      lastSample = null;
      lastPos = null;
    }
    function debug() {
      return {
        active: !!(el2 && el2.style.display === "block"),
        enabled: !!(settings2.plate || settings2.schedulePlate || settings2.pomodoroPlate),
        position: settings2.platePosition || "bottom",
        positionLocked: settings2.platePositionLocked === true,
        theme,
        running,
        lastError,
        sample: lastSample
      };
    }
    return {
      start,
      pause,
      resume,
      follow,
      verticalClearance,
      occupiedHeight,
      updatePomodoro(view) {
        if (timePlate && settings2.pomodoroPlate && isVisible()) timePlate.updateTimer(view);
      },
      applySettings,
      dispose,
      debug,
      readSample,
      getSample: function() {
        return lastSample;
      }
    };
  }

  // assets/src/input/drag.js
  function createDrag(deps) {
    var hitTest = deps.hitTest;
    var pet = deps.pet;
    var host = deps.host;
    var clampPos = deps.clampPos;
    var applyPosition = deps.applyPosition;
    var settle = deps.settle;
    var refreshBubble = deps.refreshBubble;
    var followBubble = deps.followBubble;
    var playSegment = deps.playSegment;
    var showBubble = deps.showBubble;
    var showValleySticker = deps.showValleySticker;
    var openPanel = deps.openPanel;
    var closePanel = deps.closePanel;
    var panelIsOpen = deps.panelIsOpen;
    var insidePanel = deps.insidePanel;
    var listeners = [];
    function listen(target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      listeners.push([target, type, fn, opts]);
    }
    var drag = null;
    var dragShield = null;
    var dragStyle = null;
    var swallowClick = false;
    var SHIELD_ID = "dsh-closure-pet-drag-shield";
    var BLOCK_EVENTS = ["mousedown", "selectstart", "dragstart"];
    var TOUCH_OPTS = { capture: true, passive: false };
    function blockDragEvent(e) {
      e.preventDefault();
      e.stopPropagation();
    }
    function ensureDragStyle() {
      if (dragStyle || !document.head) return;
      dragStyle = document.createElement("style");
      dragStyle.id = "dsh-closure-pet-drag-style";
      dragStyle.textContent = [
        "html.dshcl-dragging,html.dshcl-dragging body{",
        "-webkit-user-select:none !important;user-select:none !important;",
        "cursor:grabbing !important}",
        "html.dshcl-dragging *{cursor:grabbing !important}",
        // body 上的 -webkit-user-drag 不继承，图片和链接要单独点名
        "html.dshcl-dragging img,html.dshcl-dragging a{-webkit-user-drag:none !important}",
        // 触摸屏：手势开始后再改 touch-action 对本次手势无效，这里只对后续手势兜底
        "html.dshcl-dragging{touch-action:none !important;overscroll-behavior:contain}"
      ].join("");
      document.head.appendChild(dragStyle);
    }
    function beginDragLock(e) {
      ensureDragStyle();
      document.documentElement.classList.add("dshcl-dragging");
      if (!dragShield) {
        dragShield = document.createElement("div");
        dragShield.id = SHIELD_ID;
        dragShield.setAttribute("aria-hidden", "true");
        dragShield.style.cssText = [
          "position:fixed",
          "left:0",
          "top:0",
          "width:100%",
          "height:100%",
          "z-index:2147483000",
          "pointer-events:auto",
          "cursor:grabbing",
          "background:transparent",
          "touch-action:none"
        ].join(";");
        (document.body || document.documentElement).appendChild(dragShield);
      }
      for (var i = 0; i < BLOCK_EVENTS.length; i++) {
        window.addEventListener(BLOCK_EVENTS[i], blockDragEvent, true);
      }
      window.addEventListener("touchmove", blockDragEvent, TOUCH_OPTS);
      if (e) {
        try {
          e.preventDefault();
        } catch (err) {
        }
        try {
          e.stopImmediatePropagation();
        } catch (err) {
        }
      }
    }
    function endDragLock() {
      document.documentElement.classList.remove("dshcl-dragging");
      for (var i = 0; i < BLOCK_EVENTS.length; i++) {
        window.removeEventListener(BLOCK_EVENTS[i], blockDragEvent, true);
      }
      window.removeEventListener("touchmove", blockDragEvent, TOUCH_OPTS);
      if (dragShield && dragShield.parentNode) dragShield.parentNode.removeChild(dragShield);
      dragShield = null;
    }
    listen(window, "pointerdown", function(e) {
      if (window.__dshClosurePet.phase !== "running") return;
      swallowClick = false;
      if (insidePanel(e.target) || e.target?.closest?.("[data-pet-interactive]")) return;
      if (e.button !== 0) return;
      if (!hitTest(e.clientX, e.clientY)) {
        if (panelIsOpen()) closePanel();
        return;
      }
      beginDragLock(e);
      var closedPanel = panelIsOpen();
      if (closedPanel) closePanel();
      drag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: pet.pos.x,
        originY: pet.pos.y,
        moved: false,
        // 面板刚被这一下关掉：只冻结页面，不进入拖拽（免得"关面板"顺手把桌宠拖走）
        passive: closedPanel
      };
      if (!closedPanel) host.style.transition = "none";
    }, true);
    listen(window, "pointermove", function(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (e.cancelable) {
        try {
          e.preventDefault();
        } catch (err) {
        }
      }
      if (drag.passive) return;
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;
      if (!drag.moved && dx * dx + dy * dy >= DRAG_THRESHOLD_SQ) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      pet.pos = clampPos(drag.originX + dx, drag.originY + dy);
      applyPosition();
      if (followBubble) followBubble();
    }, true);
    function endDrag(e) {
      if (!drag || e && e.pointerId !== drag.pointerId) return;
      var wasDrag = drag.moved;
      var passive = drag.passive;
      drag = null;
      endDragLock();
      if (e) updateGrabCursor(e);
      swallowClick = !(e && e.type === "pointercancel");
      if (passive) return;
      host.style.transition = "opacity .35s ease";
      if (wasDrag) {
        settle();
        refreshBubble();
      } else if (!pet.segment) {
        playSegment();
        showValleySticker();
      }
    }
    function cancelDrag() {
      setGrabCursor(false);
      if (!drag) return;
      var wasDrag = drag.moved;
      drag = null;
      endDragLock();
      host.style.transition = "opacity .35s ease";
      if (wasDrag) {
        settle();
        refreshBubble();
      }
    }
    var grabCursor = false;
    var cursorRaf = 0;
    function setGrabCursor(on) {
      if (grabCursor === on) return;
      grabCursor = on;
      try {
        document.documentElement.style.cursor = on ? "grab" : "";
      } catch (err) {
      }
    }
    function updateGrabCursor(e) {
      if (!e || drag) return;
      if (window.__dshClosurePet.phase !== "running" || insidePanel(e.target)) {
        setGrabCursor(false);
        return;
      }
      setGrabCursor(hitTest(e.clientX, e.clientY));
    }
    listen(window, "mousemove", function(e) {
      if (cursorRaf) return;
      cursorRaf = requestAnimationFrame(function() {
        cursorRaf = 0;
        updateGrabCursor(e);
      });
    }, true);
    listen(window, "pointerup", endDrag, true);
    listen(window, "pointercancel", endDrag, true);
    listen(window, "blur", cancelDrag);
    listen(window, "click", function(e) {
      if (!swallowClick) return;
      swallowClick = false;
      if (insidePanel(e.target) || e.target?.closest?.("[data-pet-interactive]")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    listen(document, "contextmenu", function(e) {
      if (window.__dshClosurePet.phase !== "running") return;
      if (insidePanel(e.target) || e.target?.closest?.("[data-pet-interactive]")) return;
      if (!hitTest(e.clientX, e.clientY)) return;
      e.preventDefault();
      openPanel();
    }, true);
    listen(document, "keydown", function(e) {
      if (e.key === "Escape" && panelIsOpen()) {
        if (deps.backPanel) deps.backPanel();
        else closePanel();
      }
    }, true);
    function dispose() {
      cancelDrag();
      for (var i = 0; i < listeners.length; i++) {
        var l = listeners[i];
        try {
          l[0].removeEventListener(l[1], l[2], l[3]);
        } catch (err) {
        }
      }
      listeners.length = 0;
      if (dragShield && dragShield.parentNode) dragShield.parentNode.removeChild(dragShield);
      dragShield = null;
      if (dragStyle && dragStyle.parentNode) dragStyle.parentNode.removeChild(dragStyle);
      dragStyle = null;
      setGrabCursor(false);
      if (cursorRaf) {
        cancelAnimationFrame(cursorRaf);
        cursorRaf = 0;
      }
      try {
        document.documentElement.classList.remove("dshcl-dragging");
      } catch (err) {
      }
    }
    return { isDragging: function() {
      return !!drag;
    }, cancelDrag, dispose };
  }

  // assets/src/config/dialogues.json
  var dialogues_default = {
    idle: [
      "\u4ECA\u5929\u4E5F\u8F9B\u82E6\u4E86\uFF0C\u535A\u58EB\u3002",
      "\u9700\u8981\u6211\u5E2E\u4F60\u7BA1\u7406\u5F00\u652F\u5417\u535A\u58EB\uFF1F\u563F\u563F\u4E0D\u8D35\u4E0D\u8D35~\u4E5F\u5C31\u2026\u2026\u767E\u5206\u4E4B20\u7684\u62BD\u6210\u3002",
      "\u52A8\u529B\u5C42\u7684\u57FA\u7AD9\u6545\u969C\u4E86\uFF0C\u4EBA\u4E8B\u90E8\u6709\u7B80\u5386\u975E\u8981\u6211\u5F53\u9762\u770B\uFF0C\u540E\u52E4\u90E8\u8981\u5347\u7EA7\u7EC8\u7AEF\uFF0C\u534E\u6CD5\u7433\u627E\u6211\u4E5F\u6709\u4E8B\u2026\u2026\u535A\u58EB\uFF0C\u80FD\u4E0D\u80FD\u9EBB\u70E6\u4F60\u628A\u529E\u516C\u5BA4\u706F\u5149\u8C03\u6697\u70B9\uFF0C\u6211\u8865\u4E94\u5206\u949F\u89C9\u518D\u53BB\u2026\u2026\u545C\u2026\u2026",
      "\u91C7\u8D2D\u90E8\u8FD9\u4E48\u591A\u79CD\u7C7B\u7684\u96F6\u98DF\uFF0C\u5F53\u7136\u662F\u6709\u7279\u6B8A\u6E20\u9053\u624D\u80FD\u4E70\u5230\u5566\uFF01\u5F53\u5E74\u4E3A\u4E86\u4FEE\u597D\u7F57\u5FB7\u5C9B\uFF0C\u6211\u641E\u6765\u4E86\u54E5\u4F26\u6BD4\u4E9A\u6700\u5148\u8FDB\u7684\u5168\u81EA\u52A8\u88C5\u914D\u7EBF\uFF0C\u6BBF\u4E0B\u8FD9\u624D\u8BA9\u6211\u8D1F\u8D23\u91C7\u8D2D\u7684\u3002\u6240\u4EE5\uFF0C\u4E3A\u4E86\u652F\u6301\u91C7\u8D2D\u90E8\u7684\u5DE5\u4F5C\uFF0C\u4E0D\u8BB8\u780D\u4EF7\uFF01",
      "\u6211\u4EE5\u524D\u4F1A\u4E3A\u4E86\u53CD\u9A73\u201C\u8840\u9B54\u8BE5\u6709\u8840\u9B54\u7684\u6837\u5B50\u201D\u8DDF\u5BB6\u91CC\u4EBA\u5435\u67B6\uFF0C\u53EF\u89C1\u4E86\u534E\u6CD5\u7433\u3001\u9690\u5FB7\u6765\u5E0C\uFF0C\u751A\u81F3\u675C\u5361\u96F7\u4E4B\u540E\uFF0C\u6211\u53D1\u73B0\u8840\u9B54\u597D\u50CF\u771F\u7684\u90FD\u6709\u67D0\u79CD\u6D01\u7656\u2014\u2014\u4E0D\u8FC7\u53CD\u6B63\u8DDF\u6211\u65E0\u5173\uFF0C\u4ED6\u4EEC\u5C31\u7B97\u5438\u6211\u7684\u8840\u4E5F\u53EA\u80FD\u5438\u5230\u5496\u5561\u3002",
      "\u535A\u58EB\uFF0C\u522B\u5FD8\u4E86\u7ED9\u6211\u4E70\u70B9\u96F6\u98DF\u54E6~",
      "\u603B\u5DE5\u7A0B\u5E08\u786E\u5B9E\u4EC0\u4E48\u90FD\u8981\u61C2\uFF0C\u4E0D\u8FC7\u548C\u710A\u63A5\u91D1\u5C5E\u76F8\u6BD4\uFF0C\u8FD8\u662F\u8BA9Lancet-2\u53EB\u6211\u201C\u53EF\u7231\u7684\u53EF\u9732\u5E0C\u5C14\u59D0\u59D0\u201D\u66F4\u6709\u8DA3\u3002\u4EC0\u4E48\u975E\u8981\u5F53\u59D0\u59D0\uFF0C\u4F60\u5173\u6CE8\u7684\u91CD\u70B9\u9519\u4E86\u3002\u4E0D\u89C9\u5F97\u6709\u81EA\u5DF1\u82E6\u607C\u7684\u673A\u5668\u624D\u66F4\u50CF\u4EBA\u5417\uFF1F",
      "\u51EF\u5C14\u5E0C\u56DE\u6765\u5C31\u6BD4\u4EC0\u4E48\u90FD\u5F3A\u3002\u53EF\u5979\u65E2\u7136\u90FD\u56DE\u6765\u4E86\uFF0C\u80FD\u4E0D\u80FD\u522B\u518D\u8BA9\u6574\u4E2A\u7F57\u5FB7\u5C9B\u7684\u4E8B\u60C5\u90FD\u6765\u627E\u6211\uFF1F\u6211\u771F\u7684\u4E0D\u60F3\u5F53\u7F57\u5FB7\u5C9B\u7684\u8D1F\u8D23\u4EBA\u554A\uFF01\u518D\u8FD9\u4E48\u5E72\u4E0B\u53BB\uFF0C\u7F57\u5FB7\u5C9B\u7684\u4E0B\u4E00\u6B21\u884C\u52A8\u5C31\u662F\u4ECE\u8FC7\u52B3\u6B7B\u5730\u72F1\u91CC\u62EF\u6551\u53EF\u9732\u5E0C\u5C14\u4E86\uFF01",
      "\u5C0F\u5B69\u5B50\u8FD8\u662F\u4EFB\u6027\u70B9\u597D\uFF0C\u6211\u5F53\u5E74\u5C31\u662F\uFF0C\u6240\u4EE5\u73B0\u5728\u5FC3\u7406\u624D\u8FD9\u4E48\u5065\u5EB7\u3002\u53EF\u963F\u7C73\u5A05\u5462\uFF0C\u90A3\u4E48\u591A\u4E8B\u618B\u5728\u5FC3\u91CC\uFF0C\u8FD8\u603B\u662F\u903C\u81EA\u5DF1\u6210\u719F\u2014\u2014\u5979\u786E\u5B9E\u957F\u5927\u4E86\uFF0C\u53EF\u662F\u4ECE\u6CA1\u4EAB\u53D7\u8FC7\u5B69\u5B50\u7684\u7279\u6743\u5C31\u957F\u6210\u5927\u4EBA\uFF0C\u4E0D\u662F\u66F4\u8BA9\u4EBA\u5FC3\u75BC\u5417\uFF1F",
      "\u6211\u4E00\u5F00\u59CB\u89C1\u5230\u4F60\u7684\u65F6\u5019\uFF0C\u89C9\u5F97\u4F60\u662F\u4E2A\u8C1C\u3002\u8FD9\u4E48\u591A\u5E74\u4E0B\u6765\uFF0C\u4F60\u8EAB\u4E0A\u7684\u8C1C\u56E2\u7EC8\u4E8E\u89E3\u5F00\uFF0C\u53EF\u89E3\u5F00\u7684\u8C1C\u56E2\u5374\u6210\u4E86\u6700\u5927\u7684\u654C\u4EBA\u2026\u2026\u522B\u62C5\u5FC3\uFF0C\u4E0D\u7BA1\u524D\u9762\u662F\u4EC0\u4E48\uFF0C\u6211\u90FD\u4F1A\u5728\u5DE5\u7A0B\u90E8\u7B49\u7740\u4FEE\u4F60\u7684\u70ED\u6C34\u58F6\u7684\uFF0C\u563F\u563F\u3002"
    ],
    sadIdle: [
      "\u9884\u7B97\u7684\u4E8B\u2026\u2026\u518D\u60F3\u60F3\u529E\u6CD5\u5427\u3002",
      "\u522B\u592A\u62C5\u5FC3\uFF0C\u535A\u58EB\u3002\u73B0\u5728\u7684\u8D44\u91D1\u6211\u8FD8\u80FD\u518D\u575A\u6301\u4E00\u6BB5\u65F6\u95F4\u3002",
      "\u91C7\u8D2D\u90E8\u7684\u53F7\u7801\u6211\u5199\u5728\u4F60\u8863\u670D\u4E0A\u4E86\uFF0C\u6211\u4E0D\u5728\u4E5F\u6709\u4EBA\u63A5\u542C\u54E6\uFF01"
    ],
    thinkIdle: [
      "\u8BA9\u6211\u60F3\u60F3\u2026\u2026",
      "\u8FD9\u4E2A\u65B9\u6848\u8FD8\u53EF\u4EE5\u518D\u4F18\u5316\u4E00\u4E0B\u3002",
      "\u5B9E\u65F6\u6570\u636E\u5206\u4EAB\u5DF2\u5F00\u542F",
      "\u8981\u662F\u80FD\u628A\u4F60\u8111\u5B50\u91CC\u7684\u7A0B\u5E8F\u6539\u6539\uFF0C\u8BA9\u4F60\u522B\u518D\u5929\u5929\u7ED9\u6211\u8FD9\u4E9B\u627E\u6D3B\u5E72\uFF0C\u7B97\u4E0D\u7B97\u505A\u4E86\u4EF6\u597D\u4E8B\uFF1F",
      "\u4E00\u76F4\u76EF\u7740\u5C4F\u5E55\u5934\u90FD\u6655\u4E86\u2026\u2026\u5DE7\u514B\u529B\u5DE7\u514B\u529B\u2026\u2026",
      "\u522B\u6025\uFF0C\u6211\u8FD8\u5728\u7B97\u5462\u3002",
      "\u8FD9\u5C31\u662F\u5178\u578B\u7684\u5C4E\u5C71\u903B\u8F91",
      "\u554A\u554A\u2026\u2026\u901F\u6218\u901F\u51B3\u5427\uFF01",
      "\u4ECA\u5929\u7684\u5DE5\u4F5C\u91CF\u6709\u70B9\u5927\u554A\u535A\u58EB\u2026\u2026"
    ],
    credited: [
      "\u7ECF\u8D39\u5230\u8D26~\u53EF\u9732\u5E0C\u5C14\u7EE7\u7EED\u4E3A\u4F60\u6548\u529B\uFF01",
      "good~\u7ECF\u8D39\u5230\u8D26\u4E86\u535A\u58EB~",
      "\u611F\u8C22\u60E0\u987E~\u91C7\u8D2D\u90E8\u968F\u65F6\u6B22\u8FCE\u4E0B\u6B21\u5149\u4E34\uFF01"
    ],
    peakTime: [
      "\u5F00\u59CB\u6309\u539F\u4EF7\u6536\u8D39\u4E86\u54E6\u535A\u58EB~"
    ],
    valleyTime: [
      "\u8C37\u65F6\u5230\u4E86\uFF0C\u535A\u58EB~\u51B2\u554A\uFF01",
      "\u53EF\u9732\u5E0C\u5C14\u5927\u51CF\u4EF7\u65F6\u95F4\u5230~"
    ],
    lowBalance: [
      "\u535A\u58EB\uFF01\u9884\u7B97\u5FEB\u89C1\u5E95\u4E86\n\u8BE5\u6279\u7ECF\u8D39\u5566\uFF01"
    ],
    turnInterrupted: [
      "\u6B38\uFF1F\u600E\u4E48\u7A81\u7136\u6390\u65AD\u4E86\uFF1F",
      "\u55EF\u2026\u2026\u662F\u6709\u4EC0\u4E48\u8981\u8865\u5145\u7684\u5417\uFF1F"
    ],
    error: [
      "\u5567\uFF0C\u8FD9\u6B21\u51FA\u9519\u4E86\u535A\u58EB\u2026\u2026"
    ],
    toolSuccess: [],
    turnEnd: [],
    interact: [
      "\u4ECA\u5929\u4E5F\u8F9B\u82E6\u4E86\uFF0C\u535A\u58EB\u3002",
      "\u70E7\u70E4\u5473\u997C\u5E72\uFF0C\u6765\u4E00\u7247\uFF1F",
      "\u535A\u58EB\uFF0C\u5927\u5BB6\u8868\u73B0\u5F97\u8FD9\u4E48\u597D\uFF0C\u662F\u4E0D\u662F\u5E94\u8BE5\u91C7\u8D2D\u70B9\u4E1C\u897F\u734E\u52B1\u4E00\u4E0B\uFF1F",
      "\u7ED9\uFF0C\u5496\u5561\u3002\u770B\u4F60\u90A3\u9ED1\u773C\u5708\uFF0C\u6628\u665A\u53C8\u71AC\u591C\u4E86\u5427\uFF1F"
    ],
    interactIdle: [
      "\u4ECA\u5929\u4E5F\u8F9B\u82E6\u4E86\uFF0C\u535A\u58EB\u3002",
      "\u9700\u8981\u6211\u5E2E\u4F60\u7BA1\u7406\u5F00\u652F\u5417\u535A\u58EB\uFF1F\u563F\u563F\u4E0D\u8D35\u4E0D\u8D35~\u4E5F\u5C31\u2026\u2026\u767E\u5206\u4E4B20\u7684\u62BD\u6210\u3002",
      "\u52A8\u529B\u5C42\u7684\u57FA\u7AD9\u6545\u969C\u4E86\uFF0C\u4EBA\u4E8B\u90E8\u6709\u7B80\u5386\u975E\u8981\u6211\u5F53\u9762\u770B\uFF0C\u540E\u52E4\u90E8\u8981\u5347\u7EA7\u7EC8\u7AEF\uFF0C\u534E\u6CD5\u7433\u627E\u6211\u4E5F\u6709\u4E8B\u2026\u2026\u535A\u58EB\uFF0C\u80FD\u4E0D\u80FD\u9EBB\u70E6\u4F60\u628A\u529E\u516C\u5BA4\u706F\u5149\u8C03\u6697\u70B9\uFF0C\u6211\u8865\u4E94\u5206\u949F\u89C9\u518D\u53BB\u2026\u2026\u545C\u2026\u2026",
      "\u91C7\u8D2D\u90E8\u8FD9\u4E48\u591A\u79CD\u7C7B\u7684\u96F6\u98DF\uFF0C\u5F53\u7136\u662F\u6709\u7279\u6B8A\u6E20\u9053\u624D\u80FD\u4E70\u5230\u5566\uFF01\u5F53\u5E74\u4E3A\u4E86\u4FEE\u597D\u7F57\u5FB7\u5C9B\uFF0C\u6211\u641E\u6765\u4E86\u54E5\u4F26\u6BD4\u4E9A\u6700\u5148\u8FDB\u7684\u5168\u81EA\u52A8\u88C5\u914D\u7EBF\uFF0C\u6BBF\u4E0B\u8FD9\u624D\u8BA9\u6211\u8D1F\u8D23\u91C7\u8D2D\u7684\u3002\u6240\u4EE5\uFF0C\u4E3A\u4E86\u652F\u6301\u91C7\u8D2D\u90E8\u7684\u5DE5\u4F5C\uFF0C\u4E0D\u8BB8\u780D\u4EF7\uFF01",
      "\u6211\u4EE5\u524D\u4F1A\u4E3A\u4E86\u53CD\u9A73\u201C\u8840\u9B54\u8BE5\u6709\u8840\u9B54\u7684\u6837\u5B50\u201D\u8DDF\u5BB6\u91CC\u4EBA\u5435\u67B6\uFF0C\u53EF\u89C1\u4E86\u534E\u6CD5\u7433\u3001\u9690\u5FB7\u6765\u5E0C\uFF0C\u751A\u81F3\u675C\u5361\u96F7\u4E4B\u540E\uFF0C\u6211\u53D1\u73B0\u8840\u9B54\u597D\u50CF\u771F\u7684\u90FD\u6709\u67D0\u79CD\u6D01\u7656\u2014\u2014\u4E0D\u8FC7\u53CD\u6B63\u8DDF\u6211\u65E0\u5173\uFF0C\u4ED6\u4EEC\u5C31\u7B97\u5438\u6211\u7684\u8840\u4E5F\u53EA\u80FD\u5438\u5230\u5496\u5561\u3002",
      "\u535A\u58EB\uFF0C\u522B\u5FD8\u4E86\u7ED9\u6211\u4E70\u70B9\u96F6\u98DF\u54E6~",
      "\u603B\u5DE5\u7A0B\u5E08\u786E\u5B9E\u4EC0\u4E48\u90FD\u8981\u61C2\uFF0C\u4E0D\u8FC7\u548C\u710A\u63A5\u91D1\u5C5E\u76F8\u6BD4\uFF0C\u8FD8\u662F\u8BA9Lancet-2\u53EB\u6211\u201C\u53EF\u7231\u7684\u53EF\u9732\u5E0C\u5C14\u59D0\u59D0\u201D\u66F4\u6709\u8DA3\u3002\u4EC0\u4E48\u975E\u8981\u5F53\u59D0\u59D0\uFF0C\u4F60\u5173\u6CE8\u7684\u91CD\u70B9\u9519\u4E86\u3002\u4E0D\u89C9\u5F97\u6709\u81EA\u5DF1\u82E6\u607C\u7684\u673A\u5668\u624D\u66F4\u50CF\u4EBA\u5417\uFF1F",
      "\u51EF\u5C14\u5E0C\u56DE\u6765\u5C31\u6BD4\u4EC0\u4E48\u90FD\u5F3A\u3002\u53EF\u5979\u65E2\u7136\u90FD\u56DE\u6765\u4E86\uFF0C\u80FD\u4E0D\u80FD\u522B\u518D\u8BA9\u6574\u4E2A\u7F57\u5FB7\u5C9B\u7684\u4E8B\u60C5\u90FD\u6765\u627E\u6211\uFF1F\u6211\u771F\u7684\u4E0D\u60F3\u5F53\u7F57\u5FB7\u5C9B\u7684\u8D1F\u8D23\u4EBA\u554A\uFF01\u518D\u8FD9\u4E48\u5E72\u4E0B\u53BB\uFF0C\u7F57\u5FB7\u5C9B\u7684\u4E0B\u4E00\u6B21\u884C\u52A8\u5C31\u662F\u4ECE\u8FC7\u52B3\u6B7B\u5730\u72F1\u91CC\u62EF\u6551\u53EF\u9732\u5E0C\u5C14\u4E86\uFF01",
      "\u5C0F\u5B69\u5B50\u8FD8\u662F\u4EFB\u6027\u70B9\u597D\uFF0C\u6211\u5F53\u5E74\u5C31\u662F\uFF0C\u6240\u4EE5\u73B0\u5728\u5FC3\u7406\u624D\u8FD9\u4E48\u5065\u5EB7\u3002\u53EF\u963F\u7C73\u5A05\u5462\uFF0C\u90A3\u4E48\u591A\u4E8B\u618B\u5728\u5FC3\u91CC\uFF0C\u8FD8\u603B\u662F\u903C\u81EA\u5DF1\u6210\u719F\u2014\u2014\u5979\u786E\u5B9E\u957F\u5927\u4E86\uFF0C\u53EF\u662F\u4ECE\u6CA1\u4EAB\u53D7\u8FC7\u5B69\u5B50\u7684\u7279\u6743\u5C31\u957F\u6210\u5927\u4EBA\uFF0C\u4E0D\u662F\u66F4\u8BA9\u4EBA\u5FC3\u75BC\u5417\uFF1F",
      "\u6211\u4E00\u5F00\u59CB\u89C1\u5230\u4F60\u7684\u65F6\u5019\uFF0C\u89C9\u5F97\u4F60\u662F\u4E2A\u8C1C\u3002\u8FD9\u4E48\u591A\u5E74\u4E0B\u6765\uFF0C\u4F60\u8EAB\u4E0A\u7684\u8C1C\u56E2\u7EC8\u4E8E\u89E3\u5F00\uFF0C\u53EF\u89E3\u5F00\u7684\u8C1C\u56E2\u5374\u6210\u4E86\u6700\u5927\u7684\u654C\u4EBA\u2026\u2026\u522B\u62C5\u5FC3\uFF0C\u4E0D\u7BA1\u524D\u9762\u662F\u4EC0\u4E48\uFF0C\u6211\u90FD\u4F1A\u5728\u5DE5\u7A0B\u90E8\u7B49\u7740\u4FEE\u4F60\u7684\u70ED\u6C34\u58F6\u7684\uFF0C\u563F\u563F\u3002"
    ],
    interactSadIdle: [
      "\u9884\u7B97\u7684\u4E8B\u2026\u2026\u518D\u60F3\u60F3\u529E\u6CD5\u5427\u3002",
      "\u522B\u592A\u62C5\u5FC3\uFF0C\u535A\u58EB\u3002\u73B0\u5728\u7684\u8D44\u91D1\u6211\u8FD8\u80FD\u518D\u575A\u6301\u4E00\u6BB5\u65F6\u95F4\u3002",
      "\u91C7\u8D2D\u90E8\u7684\u53F7\u7801\u6211\u5199\u5728\u4F60\u8863\u670D\u4E0A\u4E86\uFF0C\u6211\u4E0D\u5728\u4E5F\u6709\u4EBA\u63A5\u542C\u54E6\uFF01"
    ],
    interactThinkIdle: [
      "\u8BA9\u6211\u60F3\u60F3\u2026\u2026",
      "\u8FD9\u4E2A\u65B9\u6848\u8FD8\u53EF\u4EE5\u518D\u4F18\u5316\u4E00\u4E0B\u3002",
      "\u5B9E\u65F6\u6570\u636E\u5206\u4EAB\u5DF2\u5F00\u542F",
      "\u8981\u662F\u80FD\u628A\u4F60\u8111\u5B50\u91CC\u7684\u7A0B\u5E8F\u6539\u6539\uFF0C\u8BA9\u4F60\u522B\u518D\u5929\u5929\u7ED9\u6211\u8FD9\u4E9B\u627E\u6D3B\u5E72\uFF0C\u7B97\u4E0D\u7B97\u505A\u4E86\u4EF6\u597D\u4E8B\uFF1F",
      "\u4E00\u76F4\u76EF\u7740\u5C4F\u5E55\u5934\u90FD\u6655\u4E86\u2026\u2026\u5DE7\u514B\u529B\u5DE7\u514B\u529B\u2026\u2026",
      "\u522B\u6025\uFF0C\u6211\u8FD8\u5728\u7B97\u5462\u3002",
      "\u8FD9\u5C31\u662F\u5178\u578B\u7684\u5C4E\u5C71\u903B\u8F91",
      "\u554A\u554A\u2026\u2026\u901F\u6218\u901F\u51B3\u5427\uFF01",
      "\u4ECA\u5929\u7684\u5DE5\u4F5C\u91CF\u6709\u70B9\u5927\u554A\u535A\u58EB\u2026\u2026"
    ]
  };

  // assets/src/anim/notices.js
  function pool(ctx, key, fallback) {
    const list = ctx && ctx.dialogues && ctx.dialogues[key];
    if (Array.isArray(list) && list.length) return list;
    return fallback || [];
  }
  function pick(list, avoid) {
    if (!list.length) return "";
    if (list.length === 1) return list[0];
    let out = list[Math.floor(Math.random() * list.length)];
    if (out === avoid) out = list[(list.indexOf(out) + 1) % list.length];
    return out;
  }
  function current(ctx) {
    if (ctx && ctx.query && typeof ctx.query.current === "function") {
      try {
        return ctx.query.current() || {};
      } catch (err) {
      }
    }
    return {};
  }
  function money(n) {
    if (!isFinite(Number(n))) return "\u2014";
    return "\xA5" + Number(n).toFixed(2);
  }
  function simple(text, sound) {
    return text ? { text: String(text), sound: sound || void 0 } : null;
  }
  var CreditedNotice = class {
    build(ctx) {
      const cur = current(ctx);
      const text = pick(pool(ctx, "credited", dialogues_default.credited), ctx.lastText);
      return {
        segments: [
          { text: "\u53EF\u9732\u5E0C\u5C14", tier: "title" },
          { text, tier: "body" },
          { text: "\u4F59\u989D " + money(cur.balance && cur.balance.total), tier: "number" }
        ],
        sound: "coin"
      };
    }
  };
  var ValleyTimeNotice = class {
    build(ctx) {
      const text = pick(pool(ctx, "valleyTime", dialogues_default.valleyTime), ctx.lastText);
      return simple(text);
    }
  };
  var PeakTimeNotice = class {
    build(ctx) {
      const text = pick(pool(ctx, "peakTime", dialogues_default.peakTime), ctx.lastText);
      return simple(text);
    }
  };
  var LowBalanceNotice = class {
    build(ctx) {
      const text = pick(pool(ctx, "lowBalance", dialogues_default.lowBalance), ctx.lastText);
      return simple(text, "fail");
    }
  };
  var InterruptedNotice = class {
    build(ctx) {
      const text = pick(pool(ctx, "turnInterrupted", dialogues_default.turnInterrupted), ctx.lastText);
      return simple(text, "turnfail");
    }
  };
  var ErrorNotice = class {
    build(ctx) {
      const text = pick(pool(ctx, "error", dialogues_default.error), ctx.lastText);
      return simple(text, "turnfail");
    }
  };
  var ToolFailNotice = class {
    build(ctx) {
      const name = ctx && ctx.lastFailName ? "\uFF1A" + ctx.lastFailName : "";
      return simple("\u5DE5\u5177\u8C03\u7528\u5931\u8D25" + name, "fail");
    }
  };
  var InteractNotice = class {
    build(ctx) {
      const stateKey = ctx && ctx.base === "sad" ? "interactSadIdle" : ctx && ctx.base === "think" ? "interactThinkIdle" : "interactIdle";
      const common = pool(ctx, "interact", dialogues_default.interact);
      const statePool = pool(ctx, stateKey, dialogues_default[stateKey] || []);
      const seen = new Set(common);
      const all = common.concat(statePool.filter((text) => !seen.has(text)));
      const body = pick(all, ctx.lastText);
      return body ? { dialog: body, sound: "click" } : null;
    }
  };
  var IdleChatterNotice = class {
    build(ctx) {
      const key = ctx && ctx.base === "sad" ? "sadIdle" : ctx && ctx.base === "think" ? "thinkIdle" : "idle";
      const text = pick(pool(ctx, key, dialogues_default[key] || []), ctx.lastText);
      return text ? { text } : null;
    }
  };

  // assets/src/anim/catalog.js
  var BASE_STATES = {
    idle: {
      loop: "Idle",
      enter: null,
      exit: null
    },
    sad: {
      loop: "Sad_Idle",
      enter: "Sad_Begin",
      exit: "Sad_Exit"
    },
    think: {
      loop: "Think_Idle",
      enter: "Think_Begin",
      exit: "Think_Exit"
    }
  };
  var EVENTS = {
    lowBalance: {
      videos: [],
      textOnly: true,
      priority: 20,
      queue: true,
      notice: new LowBalanceNotice()
    },
    "tool-success": {
      videos: ["Happy"],
      priority: 30,
      queue: false,
      notice: null
    },
    talk: {
      videos: ["Talk"],
      priority: 60,
      queue: true,
      persistent: true,
      notice: null
    },
    "tool-fail": {
      videos: [{ clip: "Sad_Begin", from: 0.4, to: 1.8 }],
      priority: 70,
      queue: true,
      // 固定格式“工具调用失败：工具名”，不开放文案配置。
      notice: new ToolFailNotice()
    },
    "turn-interrupted": {
      videos: [{ clip: "Sad_Begin", from: 0.4, to: 1.8 }],
      priority: 70,
      queue: false,
      notice: new InterruptedNotice()
    },
    error: {
      videos: [{ clip: "Sad_Begin", from: 0.4, to: 1.8 }],
      priority: 70,
      queue: true,
      notice: new ErrorNotice()
    },
    valley_time: {
      videos: ["Happy"],
      priority: 75,
      queue: true,
      notice: new ValleyTimeNotice()
    },
    peak_time: {
      videos: [{ clip: "Sad_Begin", from: 0.4, to: 1.8 }],
      priority: 75,
      queue: true,
      notice: new PeakTimeNotice()
    },
    interact: {
      videos: ["Interact_1", "Interact_2"],
      priority: 80,
      queue: false,
      fadeIn: 320,
      fadeOut: 320,
      notice: new InteractNotice()
    },
    // 与到账事件共用已有片段，番茄钟单独处理声音和提示。
    "focus-complete": { videos: ["Celebrate"], priority: 85, queue: false, fadeIn: 240 },
    "break-complete": { videos: ["Happy"], priority: 85, queue: false, fadeIn: 240 },
    credited: {
      videos: ["Celebrate"],
      priority: 100,
      queue: false,
      fadeIn: 320,
      notice: new CreditedNotice()
    },
    idleChatter: {
      videos: ["Talk"],
      priority: 0,
      queue: false,
      notice: new IdleChatterNotice()
    }
  };

  // assets/src/anim/machine.js
  var FAST = 1.75;
  function clipOf(name) {
    return CLIPS[name] || null;
  }
  function eventClip(def) {
    if (!def || !def.videos || !def.videos.length) return null;
    const item = def.videos[Math.floor(Math.random() * def.videos.length)];
    return typeof item === "string" ? { clip: item } : item;
  }
  function createMachine(opts) {
    opts = opts || {};
    const idleMs = (CLIPS.Idle && CLIPS.Idle.duration ? CLIPS.Idle.duration : 1.47) * 1e3;
    const s = {
      target: opts.target || "idle",
      base: { state: "idle", idleReady: false },
      active: null,
      queue: [],
      seq: 0,
      low: !!opts.low,
      work: opts.work || "idle",
      talkBlocked: false,
      fadeNext: 0
    };
    function nextId() {
      return ++s.seq;
    }
    function play(id, clip, loop, fade, speed, range) {
      const c = clipOf(clip);
      return {
        type: "play",
        id,
        clip,
        loop: !!loop,
        fade: fade || 0,
        speed: speed || 1,
        range: range || null,
        src: c ? c.src : null
      };
    }
    function beginBaseLoop(name, fx) {
      const b = BASE_STATES[name];
      if (!b) return;
      const id = nextId();
      s.base.state = name;
      s.base.idleReady = name !== "idle";
      s.active = { id, kind: "base", clip: b.loop, loop: true };
      fx.push(play(id, b.loop, true, s.fadeNext));
      s.fadeNext = 0;
      if (name === "idle") {
        fx.push({ type: "schedule", id, event: "IDLE_DONE", delay: idleMs });
      }
    }
    function startTransition(from, to, fx) {
      let clip = null;
      let toState = to;
      if (from === "idle" && to !== "idle") {
        clip = BASE_STATES[to] && BASE_STATES[to].enter;
        toState = to;
      } else if (from !== "idle" && to === "idle") {
        clip = BASE_STATES[from] && BASE_STATES[from].exit;
        toState = "idle";
      } else if (from !== "idle" && to !== "idle") {
        clip = BASE_STATES[from] && BASE_STATES[from].exit;
        toState = "idle";
      }
      if (!clip || !clipOf(clip)) {
        s.base.state = toState;
        s.active = null;
        if (toState === "idle") {
          beginBaseLoop("idle", fx);
        } else {
          beginBaseLoop(toState, fx);
        }
        return;
      }
      const id = nextId();
      const speed = s.target !== toState ? FAST : 1;
      s.active = { id, kind: "transition", clip, to: toState, speed };
      fx.push(play(id, clip, false, s.fadeNext, speed));
      s.fadeNext = 0;
    }
    function enterBaseAfterEvent(fx) {
      s.base.state = "idle";
      s.base.idleReady = true;
      s.active = null;
      if (s.queue.length && startNextQueued(fx)) return;
      if (s.work === "outputting" && !s.talkBlocked && startEvent("talk", fx)) return;
      if (s.target === "idle") beginBaseLoop("idle", fx);
      else startTransition("idle", s.target, fx);
    }
    function finishOverlay(fx) {
      const ev = s.active;
      s.active = null;
      if (ev && ev.event === "interact") s.fadeNext = EVENTS.interact.fadeOut || 0;
      if (ev && ev.persistent && s.work === "outputting" && !s.talkBlocked) {
        const def = EVENTS[ev.event];
        const item = eventClip(def);
        if (item && item.clip && clipOf(item.clip)) {
          const id = nextId();
          s.active = { id, kind: "overlay", event: ev.event, clip: item.clip, priority: def.priority, persistent: true };
          fx.push(play(id, item.clip, false, 0));
          return;
        }
      }
      if (s.queue.length && startNextQueued(fx)) {
        s.fadeNext = 0;
        return;
      }
      enterBaseAfterEvent(fx);
    }
    function startEvent(name, fx) {
      const def = EVENTS[name];
      if (!def) return false;
      const id = nextId();
      const item = def.textOnly ? null : eventClip(def);
      s.active = {
        id,
        kind: "overlay",
        event: name,
        clip: item ? item.clip : null,
        range: item && item.from !== void 0 ? item : null,
        priority: def.priority || 0,
        persistent: !!def.persistent,
        textOnly: !!def.textOnly
      };
      if (def.notice) fx.push({ type: "notice", id, event: name, notice: def.notice });
      if (def.textOnly) {
        s.active = null;
        return true;
      }
      if (!item || !item.clip || !clipOf(item.clip)) {
        s.active = null;
        enterBaseAfterEvent(fx);
        return true;
      }
      fx.push(play(id, item.clip, false, def.fadeIn || 0, 1, item.from !== void 0 ? item : null));
      return true;
    }
    function startNextQueued(fx) {
      if (!s.queue.length) return false;
      s.queue.sort(function(a, b) {
        if (b.priority !== a.priority) return b.priority - a.priority;
        return a.at - b.at;
      });
      const next = s.queue.shift();
      const def = EVENTS[next.name];
      if (def && def.textOnly) {
        const id = nextId();
        if (def.notice) fx.push({ type: "notice", id, event: next.name, notice: def.notice });
        return startNextQueued(fx);
      }
      return startEvent(next.name, fx);
    }
    function fire(name, fx) {
      const def = EVENTS[name];
      if (!def) return false;
      const priority = def.priority || 0;
      if (def.textOnly) {
        if (s.active && s.active.kind === "overlay") {
          if (def.queue) {
            s.queue.push({ name, priority, at: ++s.seq });
            return false;
          }
          if (priority > (s.active.priority || 0)) {
            s.queue.push({ name, priority, at: ++s.seq });
            return false;
          }
          return false;
        }
        const id = nextId();
        if (def.notice) fx.push({ type: "notice", id, event: name, notice: def.notice });
        return true;
      }
      if (!s.active || s.active.kind === "base") {
        s.active = null;
        return startEvent(name, fx);
      }
      if (s.active.kind === "transition") {
        if (priority <= 0) return false;
        s.active = null;
        return startEvent(name, fx);
      }
      if (def.queue) {
        s.queue.push({ name, priority, at: ++s.seq });
        return false;
      }
      if (priority > (s.active.priority || 0)) {
        s.active = null;
        return startEvent(name, fx);
      }
      if (priority === (s.active.priority || 0)) {
        s.queue.push({ name, priority, at: ++s.seq });
        return false;
      }
      return false;
    }
    function resolve(fx) {
      if (s.active) {
        if (s.active.kind !== "base") return;
        if (s.base.state === s.target) return;
        if (s.base.state === "idle" && !s.base.idleReady) return;
        startTransition(s.base.state, s.target, fx);
        return;
      }
      if (s.queue.length) {
        if (startNextQueued(fx)) return;
      }
      if (s.work === "outputting" && !s.talkBlocked) {
        if (startEvent("talk", fx)) return;
      }
      if (s.base.state !== s.target) {
        if (s.base.state === "idle" && !s.base.idleReady) {
          beginBaseLoop("idle", fx);
          return;
        }
        startTransition(s.base.state, s.target, fx);
        return;
      }
      beginBaseLoop(s.base.state, fx);
    }
    function dispatch(event, fx) {
      fx = fx || [];
      if (!event || !event.type) return fx;
      if (event.type === "CONDITIONS") {
        const wasLow = s.low;
        s.work = event.work || "idle";
        s.low = !!event.low;
        s.target = s.work === "thinking" ? "think" : s.low ? "sad" : "idle";
        if (s.work !== "outputting") s.talkBlocked = false;
        if (!wasLow && s.low) fire("lowBalance", fx);
        resolve(fx);
        return fx;
      }
      if (event.type === "FIRE") {
        fire(event.name, fx);
        return fx;
      }
      if (event.type === "CLICK") {
        if (s.work === "outputting") s.talkBlocked = true;
        fire("interact", fx);
        return fx;
      }
      if (event.type === "STARTUP_DUE") {
        fire(event.peak ? "peak_time" : "valley_time", fx);
        return fx;
      }
      if (event.type === "IDLE_CHATTER_DUE") {
        if (s.active && s.active.kind !== "base") return fx;
        fire("idleChatter", fx);
        return fx;
      }
      if (event.type === "IDLE_DONE") {
        if (s.active && s.active.kind === "base" && s.active.id === event.id && s.base.state === "idle") {
          s.base.idleReady = true;
          resolve(fx);
        }
        return fx;
      }
      if (event.type === "CLIP_ENDED") {
        if (!s.active || s.active.id !== event.id) return fx;
        if (s.active.kind === "overlay") {
          finishOverlay(fx);
          return fx;
        }
        if (s.active.kind === "transition") {
          s.base.state = s.active.to;
          s.base.idleReady = s.base.state !== "idle";
          s.active = null;
          resolve(fx);
        }
        return fx;
      }
      return fx;
    }
    return { state: s, dispatch, fire: (name) => dispatch({ type: "FIRE", name }) };
  }

  // assets/src/anim/runtime.js
  function createRuntime(deps) {
    let snapshot = null;
    let lastText = "";
    const timers = /* @__PURE__ */ new Set();
    const machine = createMachine({ target: "idle" });
    const ctx = () => {
      const s = snapshot || {};
      const period = s.period || s.periodSeq && s.period || null;
      return {
        base: machine.state.base.state,
        work: machine.state.work,
        low: machine.state.low,
        period,
        balance: s.balance || null,
        spend: s.spend || null,
        dialogues: deps.getDialogues && deps.getDialogues() || {},
        typography: deps.getTypography ? deps.getTypography() : null,
        lastText,
        lastFailName: s.tools && s.tools.lastFailName,
        query: {
          current: () => ({
            balance: s.balance || null,
            period: period ? { name: period === "peak" ? "\u5CF0\u65F6" : "\u8C37\u65F6", key: period } : null,
            spend: s.spend || null
          })
        }
      };
    };
    function execute(effects) {
      for (const effect of effects) {
        if (effect.type === "play") {
          const id = effect.id;
          deps.player.play(effect.clip, {
            id: effect.id,
            loop: effect.loop,
            fade: effect.fade,
            speed: effect.speed,
            range: effect.range,
            onEnded: () => dispatch({ type: "CLIP_ENDED", id }),
            onError: () => dispatch({ type: "CLIP_ENDED", id })
          });
        } else if (effect.type === "notice") {
          let spec = null;
          try {
            spec = effect.notice && effect.notice.build ? effect.notice.build(ctx()) : null;
          } catch (err) {
            if (deps.log) deps.log("notice build failed", effect.event, err && err.message);
          }
          if (spec) {
            if (spec.text) lastText = spec.text;
            if (spec.sound && deps.playSound) deps.playSound(spec.sound);
            if (deps.playVoice) {
              var spoken = spec.dialog || spec.text || "";
              if (!spoken && spec.segments) {
                var body = spec.segments.find((seg) => seg && (seg.tier === "body" || seg.tier === void 0));
                spoken = body ? body.text : "";
              }
              if (spoken) {
                var voiceResult = deps.playVoice(spoken);
                if (voiceResult && typeof voiceResult.then === "function" && deps.extendBubble) {
                  voiceResult.then(function(ms) {
                    if (ms > 0) deps.extendBubble(ms + 2e3);
                  }).catch(function() {
                  });
                }
              }
            }
            if (spec.dialog && deps.showDialog) deps.showDialog(spec.dialog);
            else if (deps.showNotice) deps.showNotice(spec, effect.event);
          }
        } else if (effect.type === "schedule") {
          const timer = setTimeout(() => {
            timers.delete(timer);
            dispatch({ type: effect.event, id: effect.id });
          }, effect.delay);
          timers.add(timer);
        }
      }
    }
    function dispatch(event) {
      const effects = machine.dispatch(event);
      execute(effects);
      return effects;
    }
    const idleChatterMs = deps.idleChatterMs || 0;
    const chatterChance = deps.idleChatterChance === void 0 ? 1 : deps.idleChatterChance;
    let chatterTimer = 0;
    let chatterRate = chatterChance;
    function startChatter(ms, chance) {
      if (chatterTimer) {
        clearInterval(chatterTimer);
        chatterTimer = 0;
      }
      chatterRate = chance === void 0 ? chatterRate : chance;
      if (ms > 0) {
        chatterTimer = setInterval(() => {
          if (Math.random() <= chatterRate) dispatch({ type: "IDLE_CHATTER_DUE" });
        }, ms);
      }
    }
    startChatter(idleChatterMs, chatterChance);
    return {
      machine,
      getState: () => machine.state,
      setSnapshot: (s) => {
        snapshot = s;
      },
      setConditions: (cond) => dispatch({ type: "CONDITIONS", low: !!cond.low, work: cond.work || "idle" }),
      fire: (name) => dispatch({ type: "FIRE", name }),
      click: () => {
        if (deps.ensureAudio) deps.ensureAudio();
        return dispatch({ type: "CLICK" });
      },
      startupDue: (peak) => dispatch({ type: "STARTUP_DUE", peak: !!peak }),
      idleChatterDue: () => dispatch({ type: "IDLE_CHATTER_DUE" }),
      setIdleChatterConfig: (minutes2, chance) => startChatter(Number(minutes2) * 6e4, Number(chance)),
      dispatch,
      // 旧 debug/UI 的只读投影
      get layers() {
        return {
          base: machine.state.base.state,
          work: machine.state.work,
          overlay: machine.state.active && machine.state.active.kind === "overlay" ? machine.state.active.event : null,
          clip: machine.state.active ? machine.state.active.clip : null,
          queue: machine.state.queue.map((q) => q.name),
          target: machine.state.target
        };
      },
      dispose: () => {
        if (chatterTimer) {
          clearInterval(chatterTimer);
          chatterTimer = 0;
        }
        for (const t of timers) clearTimeout(t);
        timers.clear();
      }
    };
  }

  // assets/src/render/video-player.js
  var STYLE_ID = "dsh-closure-video-style";
  var CACHE_LIMIT = 8;
  function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style2 = document.createElement("style");
    style2.id = STYLE_ID;
    style2.textContent = [
      "#dsh-closure-pet-stage{position:absolute;inset:0;overflow:hidden;pointer-events:none}",
      ".dsh-closure-video{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;opacity:0;",
      "transition:opacity var(--dsh-fade," + CLIP_FADE_MS + "ms) cubic-bezier(.4,0,.2,1);pointer-events:none;background:transparent}",
      ".dsh-closure-video.is-front{opacity:1}",
      "@media (prefers-reduced-motion: reduce){.dsh-closure-video{transition:none}}"
    ].join("");
    document.head.appendChild(style2);
  }
  function createVideoPlayer(deps) {
    var stage = deps.stage;
    var baseUrl = deps.baseUrl || "";
    var log2 = deps.log || function() {
    };
    ensureStyle();
    var videos = [];
    for (var i = 0; i < 2; i++) {
      var el2 = document.createElement("video");
      el2.className = "dsh-closure-video";
      el2.muted = true;
      el2.defaultMuted = true;
      el2.playsInline = true;
      el2.autoplay = true;
      el2.preload = "auto";
      el2.setAttribute("muted", "");
      el2.setAttribute("playsinline", "");
      stage.appendChild(el2);
      videos.push(el2);
    }
    videos[0].classList.add("is-front");
    var front = 0;
    var gen = 0;
    var currentName = null;
    var currentEl = null;
    var endedHandler = null;
    var paused = false;
    var cache = /* @__PURE__ */ Object.create(null);
    var cacheOrder = [];
    var inflight = /* @__PURE__ */ Object.create(null);
    function remember(url, objectUrl) {
      cache[url] = objectUrl;
      cacheOrder.push(url);
      while (cacheOrder.length > CACHE_LIMIT) {
        var oldest = cacheOrder.shift();
        if (oldest === url) continue;
        var stale = cache[oldest];
        if (stale && stale !== currentElSrc()) {
          URL.revokeObjectURL(stale);
          delete cache[oldest];
        }
      }
    }
    function currentElSrc() {
      return currentEl && currentEl.src ? currentEl.src : "";
    }
    function loadClip(src) {
      var url = baseUrl + src;
      if (cache[url]) return Promise.resolve(cache[url]);
      if (inflight[url]) return inflight[url];
      var task = fetch(url, { cache: "no-store" }).then(function(r) {
        if (!r.ok) throw new Error("video HTTP " + r.status + " " + url);
        return r.blob();
      }).then(function(blob) {
        var objectUrl = URL.createObjectURL(blob);
        remember(url, objectUrl);
        return objectUrl;
      }).finally(function() {
        delete inflight[url];
      });
      inflight[url] = task;
      return task;
    }
    function setFade(ms) {
      stage.style.setProperty("--dsh-fade", (ms === void 0 ? CLIP_FADE_MS : ms) + "ms");
    }
    var rangeHandler = null;
    var rangeEnd = null;
    function clearRange() {
      if (currentEl && rangeHandler) currentEl.removeEventListener("timeupdate", rangeHandler);
      rangeHandler = null;
      rangeEnd = null;
    }
    function markReady(back, name, clip, token, onEnded, opts) {
      if (token !== gen) return;
      var old = videos[front];
      clearRange();
      back.classList.add("is-front");
      if (old && old !== back) {
        old.classList.remove("is-front");
        old.onended = null;
        old.pause();
      }
      front = front === 0 ? 1 : 0;
      currentName = name;
      currentEl = back;
      endedHandler = typeof onEnded === "function" ? onEnded : null;
      var ended = function() {
        var cb = endedHandler;
        if (cb) cb(name);
      };
      back.onended = clip.loop ? function() {
        try {
          back.currentTime = 0;
          back.play();
        } catch (err) {
        }
      } : ended;
      paused = false;
      back.playbackRate = opts && opts.speed ? opts.speed : 1;
      var range = opts && opts.range;
      if (range && range.from !== void 0 && range.to !== void 0) {
        rangeEnd = Number(range.to);
        back.currentTime = Number(range.from) || 0;
        rangeHandler = function() {
          if (rangeEnd === null) return;
          if (back.currentTime >= rangeEnd - 0.01) {
            clearRange();
            back.pause();
            ended();
          }
        };
        back.addEventListener("timeupdate", rangeHandler);
      }
      back.play().catch(function(err) {
        log2("\u89C6\u9891\u64AD\u653E\u88AB\u62D2\u7EDD", name, err && err.message);
      });
    }
    function play(name, opts) {
      opts = opts || {};
      var clip = CLIPS[name];
      if (!clip) {
        log2("\u672A\u77E5\u52A8\u753B\u7247\u6BB5", name);
        return false;
      }
      if (currentName === name && !opts.restart) {
        if (typeof opts.onEnded === "function") endedHandler = opts.onEnded;
        if (currentEl && !paused) {
          if (currentEl.ended) currentEl.currentTime = 0;
          if (currentEl.paused) currentEl.play().catch(function() {
          });
        }
        return true;
      }
      var token = ++gen;
      var back = videos[front === 0 ? 1 : 0];
      back.loop = !!clip.loop;
      back.onended = null;
      setFade(opts.fade);
      loadClip(clip.src).then(function(src) {
        if (token !== gen) return;
        var onReady = function() {
          back.removeEventListener("loadeddata", onReady);
          if (token !== gen) return;
          markReady(back, name, clip, token, opts.onEnded, opts);
        };
        back.addEventListener("loadeddata", onReady);
        back.src = src;
        back.load();
        if (back.readyState >= 2) onReady();
      }).catch(function(err) {
        if (token !== gen) return;
        log2("\u89C6\u9891\u52A0\u8F7D\u5931\u8D25", name, err && err.message);
        if (typeof opts.onError === "function") opts.onError(err);
      });
      return true;
    }
    function replay() {
      if (!currentEl || !currentName) return false;
      try {
        currentEl.currentTime = 0;
        void currentEl.play();
        paused = false;
        return true;
      } catch (err) {
        return false;
      }
    }
    function pause() {
      paused = true;
      for (var i2 = 0; i2 < videos.length; i2++) videos[i2].pause();
    }
    function resume() {
      paused = false;
      if (currentEl && currentEl.paused && currentName) {
        currentEl.play().catch(function() {
        });
      }
    }
    function stop() {
      gen++;
      currentName = null;
      endedHandler = null;
      for (var i2 = 0; i2 < videos.length; i2++) {
        videos[i2].onended = null;
        videos[i2].pause();
      }
    }
    function dispose() {
      clearRange();
      stop();
      for (var key in cache) {
        try {
          URL.revokeObjectURL(cache[key]);
        } catch (err) {
        }
      }
      cache = /* @__PURE__ */ Object.create(null);
      for (var i2 = 0; i2 < videos.length; i2++) {
        if (videos[i2].parentNode) videos[i2].parentNode.removeChild(videos[i2]);
      }
      videos = [];
      currentEl = null;
    }
    return {
      play,
      replay,
      pause,
      resume,
      stop,
      dispose,
      current: function() {
        return currentName;
      },
      currentTime: function() {
        return currentEl ? currentEl.currentTime : 0;
      },
      isPaused: function() {
        return paused || !!(currentEl && currentEl.paused);
      },
      video: function() {
        return currentEl;
      }
    };
  }

  // assets/src/io/state.js
  function createState(deps) {
    var runtime = deps.runtime;
    var refreshBubble = deps.refreshBubble;
    var scheduleStartup = deps.scheduleStartup;
    var settings2 = deps.settings;
    var saveSettings2 = deps.saveSettings;
    var layout = deps.layout;
    var repositionForAnchor = deps.repositionForAnchor;
    var resolveFlip = deps.resolveFlip;
    var applyOpacity = deps.applyOpacity;
    var applyPlate = deps.applyPlate;
    var isBubbleShown = deps.isBubbleShown;
    var getPendingInteractions = deps.getPendingInteractions;
    var showApproval = deps.showApproval;
    var pollTimer = 0;
    var pollTimerMs = 0;
    var lastState = null;
    var toolPlayTimes = [];
    var TOOL_MIN_GAP = 1200;
    var TOOL_WINDOW = 1e4;
    var TOOL_WINDOW_MAX = 3;
    function canTool() {
      var now = Date.now();
      toolPlayTimes = toolPlayTimes.filter(function(t) {
        return now - t < TOOL_WINDOW;
      });
      var last = toolPlayTimes.length ? toolPlayTimes[toolPlayTimes.length - 1] : 0;
      if (now - last < TOOL_MIN_GAP) return false;
      if (toolPlayTimes.length >= TOOL_WINDOW_MAX) return false;
      toolPlayTimes.push(now);
      return true;
    }
    function applyState(s) {
      if (!s || typeof s !== "object") return;
      var prev = lastState;
      lastState = s;
      runtime.setSnapshot(s);
      if (s.config?.workSchedule) settings2.workSchedule = normalizeSchedule(s.config.workSchedule, settings2.workSchedule);
      if (typeof s.config?.offwork === "string" && OFFWORK_RE.test(s.config.offwork)) settings2.offwork = s.config.offwork;
      if (showApproval) {
        var approvals = Array.isArray(s.pendingApprovals) ? s.pendingApprovals : [];
        var interactions;
        try {
          interactions = getPendingInteractions?.();
        } catch (err) {
        }
        if (interactions && typeof interactions.get === "function") {
          approvals = approvals.filter(function(approval) {
            var interaction = interactions.get(approval.sessionId);
            return interaction?.kind === "approval" && interaction.answerable !== false && (!approval.callId || !interaction.callId || approval.callId === interaction.callId);
          });
        }
        showApproval(approvals[0], approvals.length);
      }
      var mode = s.work && s.work.mode;
      var low = !!(s.balance && s.balance.low);
      runtime.setConditions({ low, work: mode || "idle" });
      if (!prev) {
        scheduleStartup(s.period === "peak", low);
      } else {
        if (s.tools && prev.tools) {
          if (s.tools.ok > prev.tools.ok && Math.random() <= HAPPY_CHANCE && canTool()) {
            runtime.fire("tool-success");
          }
          if (s.tools.fail > prev.tools.fail && canTool()) {
            runtime.fire("tool-fail");
          }
        }
        var prevErr = prev.errors && prev.errors.count || 0;
        var curErr = s.errors && s.errors.count || 0;
        if (curErr > prevErr) runtime.fire("error");
        if (s.topUpSeq > prev.topUpSeq) runtime.fire("credited");
        var prevTurn = prev.turnEnd && prev.turnEnd.seq || 0;
        var curTurn = s.turnEnd && s.turnEnd.seq || 0;
        if (curTurn > prevTurn) {
          var kind = s.turnEnd && s.turnEnd.kind || "completed";
          if (kind !== "completed") {
            runtime.fire("turn-interrupted");
          }
        }
        if (s.periodSeq > prev.periodSeq) {
          runtime.fire(s.period === "peak" ? "peak_time" : "valley_time");
        }
      }
      if (isBubbleShown()) refreshBubble();
    }
    function pollState() {
      fetch(PREFIX + "/state", { cache: "no-store" }).then(function(r) {
        return r.ok ? r.json() : null;
      }).then(function(s) {
        try {
          applyState(s);
        } catch (err) {
        }
      }).catch(function() {
      });
    }
    function startPolling() {
      pollState();
      setPollInterval(1e3);
    }
    function setPollInterval(ms) {
      if (pollTimer && pollTimerMs === ms) return;
      if (pollTimer) clearInterval(pollTimer);
      pollTimerMs = ms;
      pollTimer = setInterval(pollState, ms);
    }
    function loadHostConfig() {
      fetch(PREFIX + "/config", { cache: "no-store" }).then(function(r) {
        return r.ok ? r.json() : null;
      }).then(function(cfg) {
        var s = cfg && cfg.settings;
        if (!s) return;
        if (s.mirror === "auto" || s.mirror === "always" || s.mirror === "never") settings2.mirror = s.mirror;
        if (isFinite(Number(s.size))) settings2.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Number(s.size)));
        if (typeof s.enabled === "boolean") settings2.enabled = s.enabled;
        if (typeof s.desktopWindow === "boolean") settings2.desktopWindow = s.desktopWindow;
        if (typeof s.bubble === "boolean") settings2.bubble = s.bubble;
        if (isFinite(Number(s.bubbleScale))) settings2.bubbleScale = Math.min(BUBBLE_SCALE_MAX, Math.max(BUBBLE_SCALE_MIN, Number(s.bubbleScale)));
        if (typeof s.bubbleTiers === "boolean") settings2.bubbleTiers = s.bubbleTiers;
        if (isFinite(Number(s.snapStrength))) settings2.snapStrength = Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, Number(s.snapStrength)));
        if (isFinite(Number(s.opacity))) settings2.opacity = Math.min(1, Math.max(0.3, Number(s.opacity)));
        if (typeof s.sound === "boolean") settings2.sound = s.sound;
        if (isFinite(Number(s.volume))) settings2.volume = Math.min(1, Math.max(0, Number(s.volume)));
        if (typeof s.voice === "boolean") settings2.voice = s.voice;
        if (s.voiceLang === "zh" || s.voiceLang === "ja") settings2.voiceLang = s.voiceLang;
        if (isFinite(Number(s.voiceVolume))) settings2.voiceVolume = Math.min(1, Math.max(0, Number(s.voiceVolume)));
        if (isFinite(Number(s.lowThreshold))) settings2.lowThreshold = Math.min(1e6, Math.max(0, Number(s.lowThreshold)));
        if (isFinite(Number(s.idleChatterMinutes))) settings2.idleChatterMinutes = Math.min(1440, Math.max(0, Number(s.idleChatterMinutes)));
        else if (isFinite(Number(s.idleChatterMs))) settings2.idleChatterMinutes = Math.min(1440, Math.max(0, Number(s.idleChatterMs) / 6e4));
        if (isFinite(Number(s.idleChatterChance))) settings2.idleChatterChance = Math.min(1, Math.max(0, Number(s.idleChatterChance)));
        if (typeof s.plate === "boolean") settings2.plate = s.plate;
        if (typeof s.schedulePlate === "boolean") settings2.schedulePlate = s.schedulePlate;
        if (typeof s.pomodoroPlate === "boolean") settings2.pomodoroPlate = s.pomodoroPlate;
        if (s.platePosition === "top" || s.platePosition === "bottom") settings2.platePosition = s.platePosition;
        if (typeof s.platePositionLocked === "boolean") settings2.platePositionLocked = s.platePositionLocked;
        if (Array.isArray(s.plateMetrics)) settings2.plateMetrics = normalizePlateMetrics(s.plateMetrics);
        if (typeof s.bubbleClock === "boolean") settings2.bubbleClock = s.bubbleClock;
        if (typeof s.offwork === "string" && OFFWORK_RE.test(s.offwork)) settings2.offwork = s.offwork;
        settings2.workSchedule = normalizeSchedule(s.workSchedule);
        if (s.dialogues && typeof s.dialogues === "object") settings2.dialogues = s.dialogues;
        settings2.hostLoaded = true;
        layout();
        repositionForAnchor();
        resolveFlip();
        applyOpacity();
        if (applyPlate) applyPlate();
        if (isBubbleShown()) refreshBubble();
        if (deps.applyEnabled) deps.applyEnabled();
        saveSettings2(true);
      }).catch(function() {
      });
    }
    function dispose() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = 0;
      }
      pollTimerMs = 0;
    }
    return {
      applyState,
      pollState,
      startPolling,
      setPollInterval,
      loadHostConfig,
      getState: function() {
        return lastState;
      },
      dispose
    };
  }

  // assets/src/shared/voice-manifest.js
  function mergeManifest(builtin, custom) {
    const result = /* @__PURE__ */ Object.create(null);
    for (const [text, entry] of Object.entries(builtin)) result[text] = { ...entry };
    for (const [text, entry] of Object.entries(custom)) {
      for (const lang of ["zh", "ja"]) {
        if (!entry?.[lang]) continue;
        const row2 = result[text] ||= {};
        if (lang === "ja") {
          if (entry.textJa) row2.textJa = entry.textJa;
          else delete row2.textJa;
        }
        row2[lang] = entry[lang];
        row2[lang + "Ms"] = entry[lang + "Ms"] || 0;
      }
    }
    return result;
  }

  // assets/src/voice.js
  async function fetchIndex(path) {
    try {
      const r = await fetch(PREFIX + path, { cache: "no-store", signal: AbortSignal.timeout(2e3) });
      const data = r.ok && await r.json();
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch {
    }
    return null;
  }
  function createVoice(getSettings) {
    let manifest, builtin, pendingBuiltin, current2;
    let revision = 0, playback = 0;
    async function load() {
      const id = ++revision;
      if (!builtin && !pendingBuiltin) {
        pendingBuiltin = fetchIndex("/assets/voice/manifest.json").then((data) => {
          pendingBuiltin = null;
          return builtin = data;
        });
      }
      const [base2, custom] = await Promise.all([builtin || pendingBuiltin, fetchIndex("/voice/manifest.json")]);
      const merged = mergeManifest(base2 || {}, custom || {});
      if (id === revision) manifest = merged;
      return merged;
    }
    function stop() {
      playback++;
      if (current2) current2.cancel();
    }
    function attempt(url, volume) {
      return new Promise((resolve) => {
        const audio = new Audio(url);
        audio.volume = volume;
        let ready = false;
        const timer = setTimeout(fail, 3e3);
        function fail() {
          clearTimeout(timer);
          if (current2?.audio === audio) {
            current2 = null;
            audio.pause();
          }
          resolve(0);
        }
        function durationReady() {
          if (ready && Number.isFinite(audio.duration) && audio.duration > 0) {
            clearTimeout(timer);
            resolve(audio.duration * 1e3);
          }
        }
        current2 = { audio, cancel: fail };
        audio.addEventListener("loadedmetadata", durationReady);
        audio.addEventListener("error", fail);
        Promise.resolve(audio.play()).then(() => {
          ready = true;
          durationReady();
        }, fail);
      }).catch(() => 0);
    }
    async function play(text) {
      const s = getSettings();
      if (!s?.voice || !text) return 0;
      const volume = Math.min(1, Math.max(0, Number(s.voiceVolume ?? s.volume ?? 0)));
      if (!volume) return 0;
      stop();
      const id = playback;
      const lang = s.voiceLang === "ja" ? "ja" : "zh";
      const snapshot = await load();
      if (id !== playback) return 0;
      const file = snapshot[text]?.[lang];
      if (!file) return 0;
      const fallback = builtin?.[text]?.[lang];
      if (file !== fallback) {
        const ms = await attempt(PREFIX + "/voice/audio/" + encodeURIComponent(file), volume);
        if (ms || id !== playback) return ms;
      }
      return fallback ? attempt(PREFIX + "/assets/voice/" + fallback, volume) : 0;
    }
    function duration2(text) {
      const s = getSettings();
      if (!s?.voice || !text) return 0;
      const ms = Number(manifest?.[text]?.[s.voiceLang === "ja" ? "jaMs" : "zhMs"]);
      return Number.isFinite(ms) && ms > 0 ? ms : 0;
    }
    function getState() {
      const s = getSettings();
      return {
        enabled: !!s?.voice,
        lang: s?.voiceLang === "ja" ? "ja" : "zh",
        manifestReady: !!manifest,
        entries: manifest ? Object.keys(manifest).length : 0
      };
    }
    return { play, duration: duration2, stop, getState, load, refresh: load };
  }

  // assets/src/main.js
  var configDialogues = dialogues_default;
  function loadDialogueConfig() {
    fetch(PREFIX + "/assets/src/config/dialogues.json", { cache: "no-store" }).then(function(r) {
      return r.ok ? r.json() : null;
    }).then(function(json) {
      if (json && typeof json === "object") configDialogues = json;
    }).catch(function() {
    });
  }
  function startPet(mountContainer, getPendingInteractions) {
    if (window.__dshClosurePet) {
      try {
        if (typeof window.__dshClosurePet.dispose === "function") window.__dshClosurePet.dispose();
      } catch (err) {
      }
      try {
        delete window.__dshClosurePet;
      } catch (err) {
        window.__dshClosurePet = void 0;
      }
    }
    window.__dshClosurePet = { phase: "boot" };
    var host = document.createElement("div");
    host.id = "dsh-closure-pet";
    host.style.cssText = [
      "position:fixed",
      "left:0",
      "top:0",
      "z-index:2147482000",
      "pointer-events:none",
      "user-select:none",
      "opacity:0",
      "will-change:transform",
      "transition:opacity .35s ease"
    ].join(";");
    var stage = document.createElement("div");
    stage.id = "dsh-closure-pet-stage";
    host.appendChild(stage);
    var note = document.createElement("div");
    note.style.cssText = 'display:none;font:11px/1.4 ui-sans-serif,system-ui,"Microsoft YaHei",sans-serif;color:#ff8f8f;text-align:center;max-width:280px';
    host.appendChild(note);
    function mount() {
      if (!document.body || document.getElementById("dsh-closure-pet")) return;
      var mountPoint = window.__dshClosurePetMount;
      var parent = mountContainer || mountPoint && mountPoint.container || document.body;
      parent.appendChild(host);
    }
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
    function fail(text) {
      window.__dshClosurePet.phase = "failed";
      window.__dshClosurePet.error = text;
      note.textContent = text;
      note.style.display = "block";
      host.style.opacity = "1";
      warn(text);
    }
    var pet = {
      current: null,
      segment: null,
      afterOverlay: null,
      think: null,
      interactDuration: 5.933,
      flipped: false,
      pos: null,
      anchor: null
    };
    var player = createVideoPlayer({
      stage,
      baseUrl: PREFIX + "/assets/video/",
      log
    });
    function layout() {
      var cssW = Math.round(CANVAS_W * settings.size);
      var cssH = Math.round(cssW * (FRAME.h / FRAME.w));
      host.style.width = cssW + "px";
      host.style.height = cssH + "px";
      applyPosition();
    }
    var layoutUi = createLayout({
      host,
      canvas: stage,
      settings,
      pet,
      plateClearance: function() {
        return plateApi ? plateApi.verticalClearance() : 0;
      }
    });
    var size = layoutUi.size;
    var clampPos = layoutUi.clampPos;
    var applyPositionRaw = layoutUi.applyPosition;
    function applyPosition() {
      applyPositionRaw();
      followPlate();
    }
    var setFlipped = layoutUi.setFlipped;
    var applyOpacity = layoutUi.applyOpacity;
    var resolveFlip = layoutUi.resolveFlip;
    var defaultPos = layoutUi.defaultPos;
    var loadPos = layoutUi.loadPos;
    var savePos = layoutUi.savePos;
    var placeFromStorage = layoutUi.placeFromStorage;
    var repositionForAnchorRaw = layoutUi.repositionForAnchor;
    function repositionForAnchor() {
      repositionForAnchorRaw();
      followPlate();
    }
    var settleRaw = layoutUi.settle;
    function settle() {
      settleRaw();
      followPlate();
    }
    var hitMask = null;
    function hitTest(clientX, clientY) {
      if (!hitMask) hitMask = buildHitMask();
      var rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      var nx = (clientX - rect.left) / rect.width;
      var ny = (clientY - rect.top) / rect.height;
      if (pet.flipped) nx = 1 - nx;
      return maskHit(hitMask, nx, ny);
    }
    var runtime = createRuntime({
      player,
      log,
      idleChatterMs: Number(settings.idleChatterMinutes || 0) * 6e4,
      idleChatterChance: settings.idleChatterChance === void 0 ? 1 : settings.idleChatterChance,
      ensureAudio: function() {
        if (audioEnsure) audioEnsure();
      },
      getDialogues: function() {
        return Object.assign({}, configDialogues, settings.dialogues || {});
      },
      getTypography: function() {
        return { tiers: settings.bubbleTiers !== false };
      },
      showNotice: function(spec) {
        if (spec && spec.segments && spec.segments.length) showBubble(spec.segments);
        else if (spec && spec.text) showBubble(spec.text);
      },
      showDialog: function(text) {
        if (bubbleApi) bubbleApi.dialog(text);
      },
      playSound: function(name) {
        playSound(name);
      },
      playVoice: function(text) {
        return voice ? voice.play(text) : Promise.resolve(0);
      },
      extendBubble: function(ms) {
        if (bubbleApi) bubbleApi.extend(ms);
      }
    });
    function start() {
      host.style.opacity = "1";
      window.__dshClosurePet.phase = "running";
      if (plateApi) plateApi.start();
    }
    function applyEnabled() {
      var on = settings.enabled !== false;
      if (on) {
        host.style.display = "";
        host.style.opacity = "1";
        window.__dshClosurePet.phase = "running";
        applyOpacity();
        try {
          resumeAnimation();
        } catch (err) {
        }
        try {
          if (plateApi) plateApi.start();
        } catch (err) {
        }
        startClockTimer();
        setPollInterval(1e3);
        return;
      }
      alerts.clear();
      closePanel();
      hideBubble();
      stopClockTimer();
      window.__dshClosurePet.phase = "disabled";
      try {
        stop();
      } catch (err) {
      }
      host.style.opacity = "0";
      host.style.display = "none";
      setPollInterval(5e3);
    }
    function stop() {
      player.pause();
      if (plateApi) plateApi.pause();
    }
    function resumeAnimation() {
      player.resume();
      if (plateApi) plateApi.resume();
    }
    function dispose() {
      try {
        stop();
      } catch (err) {
      }
      if (startupTimer) {
        clearTimeout(startupTimer);
        startupTimer = 0;
      }
      stopClockTimer();
      if (resizeTimer) {
        clearTimeout(resizeTimer);
        resizeTimer = 0;
      }
      alerts.clear();
      pomodoro.dispose();
      try {
        if (stateApi) stateApi.dispose();
      } catch (err) {
      }
      try {
        if (dragApi) dragApi.dispose();
      } catch (err) {
      }
      try {
        if (bubbleApi) bubbleApi.dispose();
      } catch (err) {
      }
      try {
        if (stickerApi) stickerApi.dispose();
      } catch (err) {
      }
      try {
        if (plateApi) plateApi.dispose();
      } catch (err) {
      }
      try {
        if (panelUi) panelUi.dispose();
      } catch (err) {
      }
      try {
        runtime.dispose();
      } catch (err) {
      }
      try {
        player.dispose();
      } catch (err) {
      }
      try {
        window.removeEventListener("resize", onResize);
      } catch (err) {
      }
      try {
        document.removeEventListener("visibilitychange", onVisibility);
      } catch (err) {
      }
      if (host && host.parentNode) host.parentNode.removeChild(host);
      hitMask = null;
      window.__dshClosurePet.phase = "disposed";
    }
    var panelUi = null;
    function openPanel() {
      if (panelUi) panelUi.open();
    }
    function closePanel() {
      if (panelUi) panelUi.close();
    }
    function panelIsOpen() {
      return panelUi ? panelUi.isOpen() : false;
    }
    function insidePanel(target) {
      return panelUi ? panelUi.contains(target) : false;
    }
    var plateApi = null;
    function applyPlate() {
      if (plateApi) plateApi.applySettings();
    }
    function followPlate() {
      if (plateApi) plateApi.follow();
    }
    function constrainPetForPlate() {
      if (!pet.pos) return;
      var pos = clampPos(pet.pos.x, pet.pos.y);
      if (pos.x === pet.pos.x && pos.y === pet.pos.y) return;
      pet.pos = pos;
      applyPositionRaw();
    }
    var dragApi = null;
    var resizeTimer = 0;
    function onResize() {
      if (window.__dshClosurePet.phase !== "running") return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() {
        layout();
        repositionForAnchor();
        if (panelUi) panelUi.reposition();
        if (bubbleApi?.isShown()) refreshBubble();
      }, 200);
    }
    window.addEventListener("resize", onResize);
    function onVisibility() {
      if (window.__dshClosurePet.phase !== "running") return;
      if (document.hidden) {
        if (dragApi) dragApi.cancelDrag();
        stop();
        setPollInterval(5e3);
      } else {
        resumeAnimation();
        setPollInterval(1e3);
        pollState();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    function resetPosition() {
      pet.pos = defaultPos();
      pet.anchor = { h: "right", v: "bottom" };
      host.style.transition = "left .22s ease, top .22s ease, opacity .35s ease";
      resolveFlip();
      applyPosition();
      savePos();
    }
    var audio = createAudio(function() {
      return settings;
    });
    var audioEnsure = audio.ensure;
    var loadSounds = audio.loadSounds;
    var playSound = audio.playSound;
    var voice = createVoice(function() {
      return settings;
    });
    voice.load();
    var bubbleApi = null;
    function showBubble(eventText, eventMs) {
      if (bubbleApi) bubbleApi.show(eventText, eventMs);
    }
    function refreshBubble() {
      if (bubbleApi) bubbleApi.refresh();
    }
    function followBubble() {
      if (bubbleApi) bubbleApi.follow();
    }
    function hideBubble() {
      if (bubbleApi) bubbleApi.hide();
    }
    var stickerApi = null;
    function showValleySticker() {
      if (stickerApi) stickerApi.show();
    }
    var clockTimer = 0;
    function syncBubbleClock() {
      if (bubbleApi && bubbleApi.setOffwork) bubbleApi.setOffwork();
    }
    function startClockTimer() {
      if (clockTimer) return;
      clockTimer = setInterval(syncBubbleClock, 6e4);
    }
    function stopClockTimer() {
      if (clockTimer) {
        clearInterval(clockTimer);
        clockTimer = 0;
      }
    }
    var stateApi = null;
    function applyState(s) {
      if (stateApi) stateApi.applyState(s);
    }
    function pollState() {
      if (stateApi) stateApi.pollState();
    }
    function startPolling() {
      if (stateApi) stateApi.startPolling();
    }
    function setPollInterval(ms) {
      if (stateApi) stateApi.setPollInterval(ms);
    }
    function loadHostConfig() {
      if (stateApi) stateApi.loadHostConfig();
    }
    var startupTimer = 0;
    var startupPending = null;
    function scheduleStartup(peak, low) {
      startupPending = { peak: !!peak, low: !!low };
      clearTimeout(startupTimer);
      startupTimer = setTimeout(runStartup, STARTUP_DELAY);
    }
    function cancelStartup() {
      if (startupTimer) clearTimeout(startupTimer);
      startupTimer = 0;
      startupPending = null;
    }
    function runStartup() {
      startupTimer = 0;
      var p = startupPending;
      startupPending = null;
      if (!p || !player) return;
      runtime.startupDue(p.peak);
    }
    const pomodoro = createPomodoro({
      render: (view) => {
        if (panelUi?.isOpen()) panelUi.updatePomodoro(view);
        plateApi?.updatePomodoro(view);
      },
      alarm: (view) => alerts.trigger(view)
    });
    var petOverlayRoot = host.parentNode || document.body;
    bubbleApi = createBubble({
      pomodoro,
      plateHeight: (side) => plateApi?.occupiedHeight(side) || 0,
      getState: function() {
        return stateApi ? stateApi.getState() : null;
      },
      pet,
      size,
      settings,
      voiceDuration: function(text) {
        return voice ? voice.duration(text) : 0;
      },
      offwork: function() {
        return settings.offwork || "";
      },
      container: petOverlayRoot
    });
    const alerts = createPomodoroAlerts({ settings, ensureAudio: audioEnsure, fire: runtime.fire, bubble: bubbleApi });
    function togglePomodoro() {
      if (!pomodoro.snapshot().active) alerts.clear();
      audioEnsure();
      pomodoro.toggle();
    }
    panelUi = createPanel({
      pomodoro,
      alerts,
      togglePomodoro,
      settings,
      saveSettings,
      resolveFlip,
      layout,
      repositionForAnchor,
      applyOpacity,
      hideBubble,
      refreshBubble,
      audioEnsure,
      loadSounds,
      playSound,
      size,
      pet,
      resetPosition,
      applyPlate,
      readPlateSample: () => plateApi.readSample(),
      getPlateSample: () => plateApi.getSample()
    });
    stickerApi = createSticker({
      getState: function() {
        return stateApi ? stateApi.getState() : null;
      },
      pet,
      size,
      settings
    });
    plateApi = createPlate({
      pomodoro,
      togglePomodoro,
      settings,
      pet,
      size,
      host,
      container: petOverlayRoot,
      constrainPet: constrainPetForPlate,
      onSample: function(sample) {
        panelUi.updatePlateMetrics(sample);
      }
    });
    stateApi = createState({
      runtime,
      refreshBubble,
      playSound,
      showApproval: bubbleApi.approval,
      getPendingInteractions,
      scheduleStartup,
      settings,
      saveSettings,
      layout,
      repositionForAnchor,
      resolveFlip,
      applyOpacity,
      applyPlate,
      applyEnabled,
      isBubbleShown: function() {
        return !!(bubbleApi && bubbleApi.isShown());
      }
    });
    dragApi = createDrag({
      hitTest,
      pet,
      host,
      clampPos,
      applyPosition,
      settle,
      refreshBubble,
      followBubble,
      playSegment: function() {
        runtime.click();
      },
      showBubble,
      showValleySticker,
      openPanel,
      closePanel,
      panelIsOpen,
      insidePanel,
      backPanel: () => panelUi.back()
    });
    function boot() {
      try {
        layout();
        hitMask = buildHitMask();
        placeFromStorage();
        applyOpacity();
        runtime.setConditions({ low: false, work: "idle" });
        start();
        startPolling();
        startClockTimer();
        applyEnabled();
        loadHostConfig();
        loadDialogueConfig();
        loadSounds();
        pomodoro.tick();
        log("\u542F\u52A8\u5B8C\u6210", ANIMATION_NAMES.length, "animations \xB7 size", settings.size, "\xB7 mirror", settings.mirror);
        window.__dshClosurePet = {
          phase: settings.enabled === false ? "disabled" : "running",
          animations: ANIMATION_NAMES,
          play: function(name, loop) {
            runtime.fire(name);
          },
          segments: function() {
            return [];
          },
          refreshVoice: () => voice.refresh(),
          openPanel,
          closePanel,
          get settings() {
            return {
              enabled: settings.enabled !== false,
              desktopWindow: settings.desktopWindow === true,
              mirror: settings.mirror,
              size: settings.size,
              bubble: settings.bubble,
              bubbleScale: settings.bubbleScale,
              bubbleTiers: settings.bubbleTiers,
              snapStrength: settings.snapStrength,
              opacity: settings.opacity,
              sound: settings.sound,
              volume: settings.volume,
              lowThreshold: settings.lowThreshold,
              idleChatterMinutes: settings.idleChatterMinutes,
              idleChatterChance: settings.idleChatterChance,
              plate: settings.plate,
              platePosition: settings.platePosition,
              platePositionLocked: settings.platePositionLocked,
              plateMetrics: settings.plateMetrics.slice(),
              schedulePlate: settings.schedulePlate,
              pomodoroPlate: settings.pomodoroPlate,
              offwork: settings.offwork || "17:30",
              workSchedule: normalizeSchedule(settings.workSchedule),
              bubbleClock: settings.bubbleClock !== false,
              dialogues: settings.dialogues || {}
            };
          },
          setSettings: function(patch, persist) {
            if (patch) {
              if (typeof patch.enabled === "boolean") settings.enabled = patch.enabled;
              if (typeof patch.desktopWindow === "boolean") settings.desktopWindow = patch.desktopWindow;
              if (patch.mirror) settings.mirror = patch.mirror;
              if (patch.size) settings.size = Number(patch.size);
              if (typeof patch.bubble === "boolean") settings.bubble = patch.bubble;
              if (patch.bubbleScale !== void 0) {
                var bs = Number(patch.bubbleScale);
                settings.bubbleScale = isFinite(bs) ? Math.min(BUBBLE_SCALE_MAX, Math.max(BUBBLE_SCALE_MIN, bs)) : 100;
              }
              if (typeof patch.bubbleTiers === "boolean") settings.bubbleTiers = patch.bubbleTiers;
              if (patch.snapStrength !== void 0) {
                var ss = Number(patch.snapStrength);
                settings.snapStrength = isFinite(ss) ? Math.min(SNAP_STRENGTH_MAX, Math.max(SNAP_STRENGTH_MIN, ss)) : SNAP_STRENGTH_MAX;
              }
              if (patch.opacity) settings.opacity = Number(patch.opacity);
              if (typeof patch.sound === "boolean") settings.sound = patch.sound;
              if (patch.volume !== void 0) settings.volume = Number(patch.volume);
              if (typeof patch.voice === "boolean") settings.voice = patch.voice;
              if (patch.voiceLang === "zh" || patch.voiceLang === "ja") settings.voiceLang = patch.voiceLang;
              if (patch.voiceVolume !== void 0) settings.voiceVolume = Math.min(1, Math.max(0, Number(patch.voiceVolume)));
              if (patch.lowThreshold !== void 0) settings.lowThreshold = Math.max(0, Number(patch.lowThreshold));
              if (patch.idleChatterMinutes !== void 0) settings.idleChatterMinutes = Math.max(0, Number(patch.idleChatterMinutes));
              if (patch.idleChatterChance !== void 0) settings.idleChatterChance = Math.min(1, Math.max(0, Number(patch.idleChatterChance)));
              if (typeof patch.plate === "boolean") settings.plate = patch.plate;
              if (typeof patch.schedulePlate === "boolean") settings.schedulePlate = patch.schedulePlate;
              if (typeof patch.pomodoroPlate === "boolean") settings.pomodoroPlate = patch.pomodoroPlate;
              if (patch.platePosition === "top" || patch.platePosition === "bottom") settings.platePosition = patch.platePosition;
              if (typeof patch.platePositionLocked === "boolean") settings.platePositionLocked = patch.platePositionLocked;
              if (Array.isArray(patch.plateMetrics)) settings.plateMetrics = normalizePlateMetrics(patch.plateMetrics);
              if (typeof patch.offwork === "string") settings.offwork = patch.offwork;
              if (patch.workSchedule) settings.workSchedule = normalizeSchedule(patch.workSchedule, settings.workSchedule);
              if (typeof patch.bubbleClock === "boolean") settings.bubbleClock = patch.bubbleClock;
              if (patch.idleChatterMinutes !== void 0 || patch.idleChatterChance !== void 0) {
                runtime.setIdleChatterConfig(settings.idleChatterMinutes, settings.idleChatterChance);
              }
              if (patch.dialogues && typeof patch.dialogues === "object") settings.dialogues = patch.dialogues;
            }
            saveSettings(persist !== false);
            layout();
            repositionForAnchor();
            resolveFlip();
            applyOpacity();
            applyEnabled();
            if (bubbleApi && bubbleApi.isShown()) refreshBubble();
            if (!settings.bubble) hideBubble();
            applyPlate();
          },
          resetPosition,
          hitTest,
          applyState,
          // 调试用：手动灌一份 /state 数据
          showBubble,
          showValleySticker,
          hideBubble,
          get layers() {
            return runtime.layers;
          },
          get sounds() {
            return audio.getState();
          },
          get voice() {
            return voice.getState();
          },
          playSound,
          runStartup,
          cancelStartup,
          get startup() {
            return { pending: !!startupPending, delay: STARTUP_DELAY };
          },
          get trackTime() {
            return player.currentTime();
          },
          get animation() {
            return player.current();
          },
          get segmentInfo() {
            return null;
          },
          get position() {
            return pet.pos && { x: pet.pos.x, y: pet.pos.y, flipped: pet.flipped };
          },
          get debug() {
            return {
              mode: "video",
              dpr: Math.min(window.devicePixelRatio || 1, 2),
              cssW: host.offsetWidth,
              cssH: host.offsetHeight,
              current: player.current(),
              paused: player.isPaused(),
              hitMask: { w: HIT_MASK_W, h: HIT_MASK_H, ready: !!hitMask, grow: HIT_GROW, forms: HIT_FORMS.length },
              settings: { mirror: settings.mirror, size: settings.size },
              clips: Object.keys(CLIPS).length,
              plate: plateApi ? plateApi.debug() : null
            };
          },
          dispose,
          resume: function() {
            resumeAnimation();
          },
          get lastState() {
            return stateApi ? stateApi.getState() : null;
          }
        };
      } catch (err) {
        fail("\u684C\u5BA0\u52A0\u8F7D\u5931\u8D25\uFF1A" + String(err && err.message || err));
      }
    }
    boot();
    return dispose;
    function playSegment2(name) {
      runtime.fire(name);
    }
  }

  // assets/src/ui/schedule-editor.js
  var styles = `
.cl-week {
  --line: var(--dsh-border, rgba(130,132,150,.32));
  --tint: rgba(122,119,230,.12);
  --accent: #6863d7;
  margin: 22px 0; padding: 16px; border: 1px solid var(--line); border-radius: 14px;
  font-size: 13px; font-variant-numeric: tabular-nums; container-type: inline-size;
}
.cl-week button, .cl-week input { font: inherit; color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; cursor: pointer; }
.cl-week button:hover:not(:disabled) { background: var(--tint); border-color: #8984ef; }
.cl-week :focus-visible { outline: 2px solid #8984ef; outline-offset: 2px; }
.cl-week button:disabled { opacity: .45; cursor: default; }
.cl-week .cw-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.cl-week h3 { font-size: 16px; margin: 0; }
.cl-week small { font-size: 12px; opacity: .7; }
.cl-week .cw-mode { display: inline-flex; border-radius: 10px; padding: 3px; background: rgba(132,132,160,.11); }
.cl-week .cw-mode button { border: none; padding: 5px 12px; }
.cl-week .cw-mode button[aria-pressed=true], .cl-week button.cw-primary { background: var(--accent); color: white; box-shadow: none; }
.cl-week .cw-mode button[aria-pressed=true]:hover, .cl-week button.cw-primary:hover:not(:disabled) { background: #5853bd; }
.cl-week .cw-single { margin-top: 12px; }
.cl-week .cw-single .cw-clock { width: 140px; }
.cl-week .cw-days { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); gap: 6px; margin: 16px 0 12px; }
.cl-week .cw-days button { padding: 8px 0; display: grid; justify-items: center; gap: 5px; font-weight: 500; }
.cl-week .cw-days span { font-size: 11px; opacity: .7; font-weight: normal; }
.cl-week button[aria-pressed=true] { border-color: #8984ef; background: var(--tint); box-shadow: inset 0 0 0 1px #8984ef; }
.cl-week .cw-slot { display: grid; grid-template-columns: minmax(80px,1fr) minmax(240px,1.8fr) 68px; gap: 12px; align-items: center; padding: 11px 0; border-bottom: 1px solid var(--line); }
.cl-week .cw-slot label { display: flex; align-items: center; gap: 9px; cursor: pointer; font-weight: 500; }
.cl-week input[type=checkbox] { width: 16px; height: 16px; accent-color: var(--accent); margin: 0; }
.cl-week .cw-times { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; }
.cl-week .cw-clock { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; min-width: 0; font-size: 14px; border: 1px solid var(--line); border-radius: 8px; position: relative; }
.cl-week .cw-clock::after { content: ''; position: absolute; right: 9px; top: 50%; width: 11px; height: 11px; transform: translateY(-50%); border: 1px solid currentColor; border-radius: 50%; background: linear-gradient(currentColor,currentColor) 5px 2px / 1px 4px no-repeat, linear-gradient(currentColor,currentColor) 5px 5px / 3px 1px no-repeat; opacity: .7; pointer-events: none; }
.cl-week .cw-clock[aria-disabled=true] { opacity: .45; }
.cl-week .cw-clock select { appearance: none; box-sizing: border-box; width: 100%; min-width: 0; padding: 7px 4px; border: 0; border-radius: 7px; background: transparent; color: inherit; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; text-align: right; }
.cl-week .cw-clock select:last-child { text-align: left; }
.cl-week .cw-clock select:hover:enabled { background: var(--tint); }
.cl-week .cw-clock select:disabled { cursor: default; }
.cl-week .cw-clock option { color: CanvasText; background: Canvas; }
.cl-week .cw-slot > small { text-align: right; }
.cl-week .cw-foot { margin-top: 14px; }
.cl-week .cw-error { margin: 10px 0 0; color: #e46648; }
.cl-week .cw-copy { margin-top: 12px; padding: 12px; background: var(--tint); border-radius: 10px; }
.cl-week .cw-copy label { display: inline-flex; align-items: center; gap: 4px; margin: 10px 12px 10px 0; cursor: pointer; }
@container (max-width: 450px) {
  .cl-week .cw-slot { grid-template-columns: 1fr auto; gap: 8px; }
  .cl-week .cw-times { grid-area: 2 / 1 / 3 / -1; }
  .cl-week .cw-days { gap: 3px; }
  .cl-week .cw-days button { font-size: 12px; }
  .cl-week .cw-days span { font-size: 10px; }
}
`;
  function duration(day) {
    const total = day.reduce((n, slot) => slot.enabled ? n + minutes(slot.end) - minutes(slot.start) : n, 0);
    if (!total) return "\u4F11\u606F";
    if (total < 60) return total + "\u5206";
    return Math.floor(total / 60) + "h" + (total % 60 ? String(total % 60).padStart(2, "0") : "");
  }
  function makeScheduleEditor(React) {
    const h = React.createElement;
    const options = (count) => Array.from({ length: count }, (_, i) => {
      const digits = String(i).padStart(2, "0");
      return h("option", { key: digits, value: digits }, digits);
    });
    const hours = options(24);
    const mins = options(60);
    function clock(label, value, onChange, disabled = false) {
      const [hour, minute] = value.split(":");
      return h(
        "div",
        { className: "cw-clock", role: "group", "aria-label": label, "aria-disabled": disabled },
        h("select", {
          "aria-label": label + "\u5C0F\u65F6",
          value: hour,
          disabled,
          onChange: (e) => onChange(e.target.value + ":" + minute)
        }, hours),
        h("span", { "aria-hidden": true }, ":"),
        h("select", {
          "aria-label": label + "\u5206\u949F",
          value: minute,
          disabled,
          onChange: (e) => onChange(hour + ":" + e.target.value)
        }, mins)
      );
    }
    return function ScheduleEditor({ settings: settings2, patch }) {
      const value = settings2.workSchedule || initialSchedule(settings2.offwork);
      const onChange = (workSchedule) => patch({ workSchedule });
      const [index, setIndex] = React.useState(() => weekday(/* @__PURE__ */ new Date()));
      const [draft, setDraft] = React.useState(null);
      const [targets, setTargets] = React.useState(null);
      const day = draft || value.days[index];
      const error = dayError(day);
      function select(i) {
        if (i === index) return;
        setIndex(i);
        setDraft(null);
        setTargets(null);
      }
      function edit(i, patch2) {
        const next = day.map((slot, j) => i === j ? { ...slot, ...patch2 } : slot);
        if (dayError(next)) return setDraft(next);
        setDraft(null);
        onChange({ ...value, days: value.days.map((old, j) => j === index ? next : old) });
      }
      function copy() {
        const days = value.days.map((old, j) => targets.includes(j) ? day.map((s) => ({ ...s })) : old);
        onChange({ ...value, days });
        setTargets(null);
      }
      return h(
        "section",
        { className: "cl-week", "aria-label": "\u6BCF\u5468\u4F5C\u606F" },
        h("style", null, styles),
        h(
          "div",
          { className: "cw-line" },
          h("h3", null, "\u4E0B\u73ED\u65F6\u95F4"),
          h(
            "div",
            { className: "cw-mode", role: "group", "aria-label": "\u65E5\u7A0B\u6A21\u5F0F" },
            ["\u6BCF\u5929\u76F8\u540C", "\u6309\u661F\u671F\u8BBE\u7F6E"].map((name, i) => h("button", {
              type: "button",
              key: name,
              "aria-pressed": value.enabled === !!i,
              onClick: () => {
                if (value.enabled === !!i) return;
                setDraft(null);
                setTargets(null);
                onChange({ ...value, enabled: !!i });
              }
            }, name))
          )
        ),
        !value.enabled ? h(
          "div",
          { className: "cw-line cw-single" },
          h("small", null, "\u6BCF\u5929\u7684\u4E0B\u73ED\u65F6\u95F4"),
          clock("\u6BCF\u5929\u7684\u4E0B\u73ED\u65F6\u95F4", settings2.offwork || OFFWORK_DEFAULT, (offwork) => patch({ offwork }))
        ) : h(
          "div",
          null,
          h(
            "div",
            { className: "cw-days", role: "group", "aria-label": "\u9009\u62E9\u661F\u671F" },
            WEEKDAYS.map((name, i) => h("button", {
              type: "button",
              key: name,
              "aria-pressed": i === index,
              onClick: () => select(i)
            }, name, h("span", { title: "\u5F53\u5929\u603B\u5DE5\u65F6" }, duration(value.days[i]))))
          ),
          day.map((slot, i) => {
            const label = PERIODS[i];
            const time = (key, title) => clock(label + title, slot[key], (v) => edit(i, { [key]: v }), !slot.enabled);
            return h(
              "div",
              { className: "cw-slot", key: index + label },
              h("label", null, h("input", {
                type: "checkbox",
                checked: slot.enabled,
                onChange: (e) => edit(i, e.target.checked ? { enabled: true } : { ...value.days[index][i], enabled: false })
              }), label),
              h("div", { className: "cw-times" }, time("start", "\u5F00\u59CB"), h("small", null, "\u81F3"), time("end", "\u7ED3\u675F")),
              h("small", null, !slot.enabled ? "\u672A\u542F\u7528" : endLabel(day, i))
            );
          }),
          error && h("p", { role: "alert", className: "cw-error" }, error + "\u3002\u672C\u6B21\u4FEE\u6539\u672A\u4FDD\u5B58\u3002"),
          h(
            "div",
            { className: "cw-line cw-foot" },
            h("small", null, WEEKDAYS[index] + " \xB7 " + (day.some((s) => s.enabled) ? "\u53D6\u6D88\u5168\u90E8\u52FE\u9009\u5373\u4E3A\u4F11\u606F\u65E5" : "\u5168\u5929\u4F11\u606F")),
            h("button", {
              type: "button",
              disabled: !!error,
              "aria-expanded": !!targets,
              onClick: () => setTargets(targets ? null : [])
            }, targets ? "\u53D6\u6D88\u590D\u5236" : "\u590D\u5236\u5230\u5176\u4ED6\u5929")
          ),
          targets && h(
            "div",
            { className: "cw-copy" },
            h("strong", null, "\u7528" + WEEKDAYS[index] + "\u7684\u5B89\u6392\u8986\u76D6\u6240\u9009\u65E5\u671F"),
            h("div", null, WEEKDAYS.map((name, i) => i !== index && h(
              "label",
              { key: name },
              h("input", {
                type: "checkbox",
                checked: targets.includes(i),
                onChange: (e) => setTargets(e.target.checked ? [...targets, i] : targets.filter((j) => j !== i))
              }),
              name
            ))),
            h(
              "div",
              { className: "cw-line" },
              h("button", { type: "button", onClick: () => setTargets([0, 1, 2, 3, 4].filter((i) => i !== index)) }, "\u9009\u4E2D\u5DE5\u4F5C\u65E5"),
              h("button", { type: "button", className: "cw-primary", disabled: !!error || !targets.length, onClick: copy }, "\u786E\u8BA4\u590D\u5236")
            )
          )
        )
      );
    };
  }

  // assets/src/ui/voice/drag.js
  function guardVoiceDrag(dialog, zoneRef) {
    const win = dialog.ownerDocument.defaultView;
    const events = ["dragenter", "dragover", "dragleave", "drop"];
    function intercept(e) {
      if (!dialog.open) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const zone = zoneRef.current;
      const inside = zone && e.composedPath().includes(zone.node);
      const data = e.dataTransfer;
      if (e.type === "drop") {
        zone?.highlight(false);
        if (inside && data?.files.length) zone.pick(data.files);
      } else if (e.type === "dragleave") {
        if (!inside || !zone.node.contains(e.relatedTarget)) zone?.highlight(false);
      } else {
        const accept = Boolean(inside && data?.types.includes("Files"));
        if (data) data.dropEffect = accept ? "copy" : "none";
        zone?.highlight(accept);
      }
    }
    for (const type of events) win.addEventListener(type, intercept, { capture: true });
    return () => {
      for (const type of events) win.removeEventListener(type, intercept, { capture: true });
    };
  }

  // assets/src/ui/voice/waveform.js
  function mono(buffer) {
    const samples = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const channel = buffer.getChannelData(c);
      for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / buffer.numberOfChannels;
    }
    return samples;
  }
  function pcm16(samples, rate, start = 0, end = samples.length) {
    if (!Number.isInteger(rate) || rate < 8e3 || rate > 48e3 || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > samples.length || end - start < rate / 100 || end - start > rate * 120 || (end - start) * 2 + 44 > 8388608)
      throw Error("\u9009\u533A\u9700\u5728 0.01\u2013120 \u79D2\u4E4B\u95F4\uFF0C\u4E14\u4E0D\u8D85\u8FC7 8 MiB");
    const bytes = new ArrayBuffer(44 + 2 * (end - start));
    const view = new DataView(bytes);
    const u32 = (offset, n) => view.setUint32(offset, n, true);
    const u16 = (offset, n) => view.setUint16(offset, n, true);
    const tag = (offset, str) => [...str].forEach((s, i) => view.setUint8(offset + i, s.charCodeAt(0)));
    tag(0, "RIFF");
    u32(4, bytes.byteLength - 8);
    tag(8, "WAVEfmt ");
    u32(16, 16);
    u16(20, 1);
    u16(22, 1);
    u32(24, rate);
    u32(28, rate * 2);
    u16(32, 2);
    u16(34, 16);
    tag(36, "data");
    u32(40, bytes.byteLength - 44);
    for (let i = start; i < end; i++) {
      const v = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + (i - start) * 2, Math.round(v * (v < 0 ? 32768 : 32767)), true);
    }
    return bytes;
  }
  function trimSilence(samples, rate) {
    const step = Math.max(1, Math.round(rate / 100));
    let first = -1, last = 0;
    for (let i = 0; i < samples.length; i += step) {
      const stop = Math.min(samples.length, i + step);
      let power = 0;
      for (let j = i; j < stop; j++) power += samples[j] ** 2;
      if (power / (stop - i) < 1e-4) continue;
      if (first < 0) first = i;
      last = stop;
    }
    return first < 0 ? null : [Math.max(0, first - step * 6), Math.min(samples.length, last + step * 6)];
  }
  function moveEdge([a, b], edge, point, length, min) {
    return edge === 0 ? [Math.max(0, Math.min(b - min, Math.round(point))), b] : [a, Math.min(length, Math.max(a + min, Math.round(point)))];
  }
  function peaks(samples, width) {
    const heights = new Float32Array(width);
    for (let i = 0; i < samples.length; i++) {
      const x = Math.floor(i * width / samples.length);
      heights[x] = Math.max(heights[x], Math.abs(samples[i]));
    }
    return heights;
  }
  function draw(canvas, heights, [a, b], length) {
    const ctx = canvas.getContext("2d");
    const left = a * canvas.width / length, right = b * canvas.width / length;
    ctx.fillStyle = "#192234";
    ctx.fillRect(0, 0, canvas.width, 140);
    ctx.fillStyle = "#284c59";
    ctx.fillRect(left, 0, right - left, 140);
    heights.forEach((amp, x) => {
      ctx.fillStyle = x < left || x >= right ? "#52657b" : "#7be0cc";
      const y = Math.max(1, Math.round(amp * 68));
      ctx.fillRect(x, 70 - y, 1, y * 2);
    });
    ctx.fillStyle = "#ffcc72";
    for (const x of [left, right]) ctx.fillRect(Math.min(canvas.width - 4, x), 0, 4, 140);
  }

  // assets/src/ui/voice/api.js
  var base = PREFIX + "/voice/";
  var messages = {
    PRTS_MANUAL_IMPORT_REQUIRED: "PRTS \u76EE\u524D\u9700\u624B\u52A8\u5BFC\u5165\uFF0C\u8BF7\u9009\u62E9\u672C\u5730\u97F3\u9891\u5E76\u586B\u5199\u9010\u5B57\u7A3F\u3002",
    CLIP_CHANGED: "\u539F\u6587\u4EF6\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u8BED\u97F3\u5E93\u540E\u91CD\u65B0\u64CD\u4F5C\u3002",
    INVALID_TICKET: "\u76EE\u5F55\u6388\u6743\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u3002",
    LOCAL_ORIGIN_REQUIRED: "\u8BF7\u4ECE\u672C\u673A DSH \u7684\u540C\u6E90\u9875\u9762\u64CD\u4F5C\u3002",
    INVALID_WAV: "\u97F3\u9891\u683C\u5F0F\u4E0D\u652F\u6301\uFF0C\u8BF7\u6362\u4E00\u4E2A\u6587\u4EF6\u3002",
    QUEUE_FULL: "\u961F\u5217\u5DF2\u6EE1\uFF0C\u8BF7\u5148\u5904\u7406\u5019\u9009\u3002",
    REFERENCE_NOT_FOUND: "\u53C2\u8003\u7D20\u6750\u5DF2\u5220\u9664\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u3002",
    ROOT_EXISTS: "\u5B89\u88C5\u76EE\u5F55\u5DF2\u5B58\u5728\uFF0C\u4E0D\u4F1A\u8986\u76D6\u3002",
    JOB_NOT_FOUND: "\u4EFB\u52A1\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u751F\u6210\u3002"
  };
  async function request(path, method = "GET", data) {
    const form = data instanceof FormData;
    const response = await fetch(base + path, {
      method,
      cache: "no-store",
      headers: {
        ...method !== "GET" && { "X-DSH-Voice": "1" },
        ...!form && data && { "Content-Type": "application/json" }
      },
      body: form ? data : JSON.stringify(data)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result)
      throw Object.assign(Error(messages[result?.error] || result?.error || `\u8BF7\u6C42\u5931\u8D25 (${response.status})`), {
        status: response.status
      });
    return result;
  }
  function upload(fields, samples, rate, ...range) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    form.set("audio", new Blob([pcm16(samples, rate, ...range)], { type: "audio/wav" }), "clip.wav");
    return form;
  }
  var langName = (lang) => lang === "ja" ? "\u65E5\u8BED" : "\u4E2D\u6587";
  function controls2({ createElement: h }) {
    return {
      button: (label, onClick, disabled = false, className = "") => h("button", { type: "button", onClick, disabled, className }, label),
      row: (...children) => h("div", { className: "cv-row" }, ...children),
      player: (path) => h("audio", {
        key: path,
        src: base + path,
        controls: true,
        preload: path.startsWith("jobs/") ? "metadata" : "none",
        onPlay: (e) => e.target.closest("dialog")?.querySelectorAll("audio").forEach((a) => {
          if (a !== e.target) a.pause();
        })
      }),
      language: (value, change) => h(
        "select",
        { "aria-label": "\u8BED\u8A00", value, onChange: (e) => change(e.target.value) },
        ...["zh", "ja"].map((lang) => h("option", { key: lang, value: lang }, langName(lang)))
      )
    };
  }

  // assets/src/ui/voice/editor.js
  function makeEditor(React) {
    const { createElement: h, useRef, useEffect, useState } = React;
    const { button: button2, row: row2 } = controls2(React);
    return function Editor({ clip, close, saved, run, busy }) {
      const canvas = useRef(null), drag = useRef(null), source = useRef(null);
      const [audio, setAudio] = useState(null), [range, setRange] = useState([0, 0]), [error, setError] = useState("");
      function stop() {
        source.current?.stop();
        source.current = null;
      }
      useEffect(() => {
        const controller = new AbortController();
        let ctx2;
        async function read() {
          const res = await fetch(base + "audio/" + clip.previous, { signal: controller.signal });
          if (!res.ok) throw Error("\u97F3\u9891\u4E0D\u53EF\u7528\uFF0C\u8BF7\u5237\u65B0\u8BED\u97F3\u5E93\u3002");
          const bytes = await res.arrayBuffer();
          if (controller.signal.aborted) return;
          ctx2 = new AudioContext({ sampleRate: new DataView(bytes).getUint32(24, true) });
          const buffer2 = await ctx2.decodeAudioData(bytes);
          if (controller.signal.aborted) return;
          const samples2 = mono(buffer2);
          setRange([0, samples2.length]);
          setAudio({ ctx: ctx2, samples: samples2, buffer: buffer2, heights: peaks(samples2, 900) });
        }
        read().catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
        return () => {
          controller.abort();
          stop();
          ctx2?.close();
        };
      }, [clip.previous]);
      useEffect(() => {
        if (audio) draw(canvas.current, audio.heights, range, audio.samples.length);
      }, [audio, range]);
      if (!audio) return row2(error || "\u89E3\u7801\u97F3\u9891\u4E2D\u2026", button2("\u8FD4\u56DE", close));
      const { ctx, samples, buffer } = audio, n = samples.length, rate = buffer.sampleRate;
      const seconds = (x) => (x / rate).toFixed(3) + " s";
      const edge = (i, x) => {
        stop();
        setRange((old) => moveEdge(old, i, x, n, Math.ceil(rate / 100)));
      };
      function pointer(e) {
        const rect = canvas.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) * n / rect.width;
        if (e.type === "pointerdown") {
          canvas.current.setPointerCapture(e.pointerId);
          drag.current = x < (range[0] + range[1]) / 2 ? 0 : 1;
        }
        if (drag.current !== null) edge(drag.current, x);
      }
      async function play([a, b]) {
        await ctx.resume();
        stop();
        const node = source.current = ctx.createBufferSource();
        node.buffer = buffer;
        node.connect(ctx.destination);
        node.start(0, a / rate, (b - a) / rate);
      }
      return h(
        "section",
        null,
        h("strong", null, "\u526A\u5207 \xB7 " + clip.textZh),
        h("p", null, "\u62D6\u52A8\u91D1\u8272\u8FB9\u754C\u6216\u4F7F\u7528\u4E0B\u65B9\u6ED1\u5757\u3002\u4FDD\u5B58\u540E\u4ECD\u53EF\u6062\u590D\u9996\u6B21\u539F\u58F0\u3002"),
        h("canvas", {
          width: 900,
          height: 140,
          ref: canvas,
          style: { width: "100%", touchAction: "none", cursor: "ew-resize" },
          onPointerDown: pointer,
          onPointerMove: pointer,
          onLostPointerCapture: () => {
            drag.current = null;
          }
        }),
        ...range.map(
          (value, i) => h(
            "label",
            { key: i, className: "cv-row" },
            i ? "\u7ED3\u675F" : "\u5F00\u59CB",
            h("input", { type: "range", min: 0, max: n, value, onChange: (e) => edge(i, +e.target.value) }),
            seconds(value)
          )
        ),
        row2(
          button2("\u64AD\u653E\u5168\u6587", () => run(() => play([0, n]))),
          button2("\u64AD\u653E\u9009\u533A \xB7 " + seconds(range[1] - range[0]), () => run(() => play(range))),
          button2("\u505C\u6B62", stop),
          button2("\u53BB\u9996\u5C3E\u9759\u97F3", () => {
            stop();
            const next = trimSilence(samples, rate);
            if (next) setRange(next);
            setError(next ? "" : "\u672A\u68C0\u6D4B\u5230\u6709\u6548\u58F0\u97F3\uFF0C\u5DF2\u4FDD\u7559\u539F\u9009\u533A\u3002");
          }),
          button2("\u91CD\u7F6E", () => {
            stop();
            setRange([0, n]);
            setError("");
          })
        ),
        h("small", null, "\u9996\u5C3E\u505C\u987F\u8FC7\u957F\uFF1F\u70B9\u51FB\u300C\u53BB\u9996\u5C3E\u9759\u97F3\u300D\u81EA\u52A8\u8C03\u6574\u9009\u533A\uFF0C\u8BD5\u542C\u786E\u8BA4\u540E\u518D\u4FDD\u5B58\u3002"),
        error,
        row2(
          button2("\u53D6\u6D88", close, busy),
          button2(
            "\u4FDD\u5B58\u9009\u533A\u5E76\u7ED1\u5B9A",
            () => run(async () => {
              stop();
              await request("clips", "PUT", upload(clip, samples, rate, ...range));
              await saved();
              close();
            }),
            busy,
            "primary"
          )
        )
      );
    };
  }

  // assets/src/ui/voice/references.js
  function makeReferences(React) {
    const { createElement: h, useState, useRef } = React;
    const { button: button2, row: row2, player, language } = controls2(React);
    return function References({ refs, reload, run, busy, choose, dropZone }) {
      const [lang, setLang] = useState("zh"), [transcript, setTranscript] = useState(""), [allow, setAllow] = useState(false);
      const [file, setFile] = useState(null);
      const [items, setItems] = useState([]);
      const [selected, setSelected] = useState("");
      const [notice, setNotice] = useState("");
      const [dragging, setDragging] = useState(false);
      const input = useRef(null);
      const entry = items.find((item) => String(item.id) === selected);
      async function loadWiki() {
        setNotice("\u6B63\u5728\u8BFB\u53D6\u8BED\u97F3\u8BB0\u5F55\u2026");
        try {
          const data = await request("prts");
          setItems(data.items);
          setNotice("\u5DF2\u8BFB\u53D6 " + data.items.length + " \u6761\u8BED\u97F3\u8BB0\u5F55\u3002\u53EA\u9884\u586B\u6587\u5B57\uFF0C\u8BF7\u81EA\u884C\u9009\u62E9\u6709\u6743\u4F7F\u7528\u7684\u672C\u5730\u97F3\u9891\u3002");
        } catch (e) {
          setNotice(
            (e.message === "PRTS_TIMEOUT" ? "\u8BFB\u53D6 PRTS \u8D85\u65F6\u3002" : "\u6682\u65F6\u65E0\u6CD5\u8BFB\u53D6 PRTS \u6761\u76EE\u3002") + "\u4ECD\u53EF\u624B\u52A8\u586B\u5199\u9010\u5B57\u7A3F\u5E76\u5BFC\u5165\u672C\u5730\u97F3\u9891\u3002"
          );
        }
      }
      function select(id, code) {
        const next = items.find((item) => String(item.id) === id);
        if (next && transcript.trim() && transcript !== (entry?.transcripts[lang] || "") && !confirm("\u5207\u6362\u5C06\u66FF\u6362\u5F53\u524D\u9010\u5B57\u7A3F\uFF0C\u7EE7\u7EED\uFF1F"))
          return;
        setLang(code);
        setSelected(id);
        if (next || entry) setTranscript(next?.transcripts[code] || "");
        setAllow(false);
      }
      function pick2(files) {
        setDragging(false);
        if (busy) return;
        setAllow(false);
        setFile(null);
        const audio = files[0];
        if (files.length !== 1 || audio.size > 16 * 1024 * 1024 || !(audio.type.startsWith("audio/") || /\.(wav|mp3|ogg|opus|flac|m4a|aac|webm)$/i.test(audio.name))) {
          setNotice("\u8BF7\u4E00\u6B21\u9009\u62E9\u4E00\u4E2A\u4E0D\u8D85\u8FC7 16 MiB \u7684\u672C\u5730\u97F3\u9891\u6587\u4EF6\u3002");
          return;
        }
        setFile(files[0]);
        setNotice("");
      }
      async function add() {
        if (!file || file.size > 16 * 1024 * 1024) throw Error("\u8BF7\u9009\u62E9\u4E0D\u8D85\u8FC7 16 MiB \u7684\u672C\u5730\u97F3\u9891\u3002");
        const ctx = new AudioContext({ sampleRate: 16e3 });
        try {
          const audio = await ctx.decodeAudioData(await file.arrayBuffer());
          if (audio.duration < 0.1 || audio.duration > 30) throw Error("\u53C2\u8003\u97F3\u9891\u9700\u5728 0.1\u201330 \u79D2\u4E4B\u95F4\u3002");
          const ref = await request(
            "references",
            "POST",
            upload({ lang, transcript: transcript.trim(), consent: "true" }, mono(audio), audio.sampleRate)
          );
          await reload();
          choose(ref);
        } finally {
          await ctx.close();
        }
      }
      return h(
        "section",
        null,
        h("strong", null, "\u5BFC\u5165\u672C\u5730\u53C2\u8003\u97F3\u9891"),
        h("p", null, "\u5EFA\u8BAE 3\u201310 \u79D2\u5E72\u51C0\u4EBA\u58F0\u3002\u652F\u6301\u6D4F\u89C8\u5668\u53EF\u89E3\u7801\u7684\u97F3\u9891\uFF0C\u81EA\u52A8\u8F6C\u4E3A 16 kHz \u5355\u58F0\u9053 WAV\u3002"),
        row2(
          button2("\u4ECE PRTS \u5BFC\u5165", () => run(loadWiki), busy),
          h(
            "a",
            {
              href: "https://prts.wiki/w/\u53EF\u9732\u5E0C\u5C14/\u8BED\u97F3\u8BB0\u5F55",
              target: "_blank",
              rel: "noopener noreferrer",
              style: { color: "#99ead6", textDecoration: "underline" }
            },
            "\u6253\u5F00 PRTS \u5B98\u65B9\u9875\u9762 \u2197"
          )
        ),
        notice && h("p", { role: "status" }, notice),
        row2(
          language(lang, (code) => select(selected, code)),
          items.length > 0 && h(
            "select",
            {
              "aria-label": "PRTS \u8BED\u97F3\u6761\u76EE",
              value: selected,
              disabled: busy,
              onChange: (e) => select(e.target.value, lang)
            },
            h("option", { value: "" }, "\u9009\u62E9\u8BED\u97F3\u6761\u76EE\uFF08" + items.length + "\uFF09"),
            ...items.map(
              (item) => h("option", { key: item.id, value: String(item.id) }, item.id + " \xB7 " + item.title)
            )
          )
        ),
        entry && h("small", null, entry.filename + " \xB7 \u8BF7\u8BD5\u542C\u5E76\u6821\u5BF9\u9010\u5B57\u7A3F"),
        entry && lang === "ja" && !entry.transcripts.ja && h("p", { className: "cv-warn" }, "Wiki \u6682\u65E0\u65E5\u6587\u9010\u5B57\u7A3F\uFF0C\u8BF7\u624B\u52A8\u586B\u5199\u5E76\u6821\u5BF9\u3002"),
        h(
          "div",
          {
            ref: (node) => {
              dropZone.current = node ? { node, highlight: setDragging, pick: pick2 } : null;
            },
            style: {
              border: "2px dashed " + (dragging ? "#81dfc8" : "#567085"),
              padding: 12,
              margin: "12px 0",
              background: dragging ? "#284c59" : "transparent"
            }
          },
          h("input", {
            ref: input,
            hidden: true,
            type: "file",
            accept: "audio/*",
            "aria-label": "\u672C\u5730\u53C2\u8003\u97F3\u9891",
            onChange: (e) => {
              if (e.target.files.length) pick2(e.target.files);
              e.target.value = "";
            }
          }),
          row2(
            button2("\u9009\u62E9\u672C\u5730\u97F3\u9891", () => input.current.click(), busy),
            file ? file.name : "\u6216\u5C06\u4E00\u4E2A\u97F3\u9891\u6587\u4EF6\u62D6\u5230\u8FD9\u91CC"
          )
        ),
        h("textarea", {
          value: transcript,
          maxLength: 2e3,
          onChange: (e) => setTranscript(e.target.value),
          placeholder: "\u9010\u5B57\u586B\u5199\u53C2\u8003\u97F3\u9891\u4E2D\u5B9E\u9645\u8BF4\u51FA\u7684\u5185\u5BB9"
        }),
        h(
          "label",
          null,
          h("input", { type: "checkbox", checked: allow, onChange: (e) => setAllow(e.target.checked) }),
          " \u6211\u6709\u6743\u4F7F\u7528\u6B64\u97F3\u9891\u8FDB\u884C\u8BED\u97F3\u751F\u6210"
        ),
        row2(button2("\u5BFC\u5165\u5E76\u9009\u7528", () => run(add), busy || !file || !allow || !transcript.trim(), "primary")),
        h("h4", null, "\u5DF2\u5BFC\u5165 \xB7 " + refs.length),
        ...refs.map(
          (ref) => h(
            "article",
            { key: ref.id },
            langName(ref.lang) + " \xB7 " + ref.transcript,
            row2(
              player(`references/${ref.id}/audio`),
              button2("\u9009\u7528", () => choose(ref)),
              button2(
                "\u5220\u9664",
                () => run(async () => {
                  if (!confirm("\u5220\u9664\u53C2\u8003\u7D20\u6750\uFF1F\u5DF2\u4FDD\u5B58\u7684\u8BED\u97F3\u4E0D\u4F1A\u53D7\u5F71\u54CD\u3002")) return;
                  await request("references", "DELETE", { id: ref.id });
                  await reload();
                }),
                busy
              )
            )
          )
        )
      );
    };
  }

  // assets/src/ui/voice/installer.js
  var stages = {
    absent: "\u672A\u5B89\u88C5",
    preflight: "\u73AF\u5883\u9884\u68C0",
    source: "\u83B7\u53D6\u6E90\u7801",
    environment: "\u51C6\u5907 Conda \u73AF\u5883",
    dependencies: "\u5B89\u88C5\u4F9D\u8D56",
    model: "\u4E0B\u8F7D\u6A21\u578B",
    verify: "\u9A8C\u8BC1\u6A21\u578B",
    ready: "\u5DF2\u5C31\u7EEA",
    paused: "\u5DF2\u6682\u505C",
    failed: "\u5B89\u88C5\u5931\u8D25",
    uninstalling: "\u5378\u8F7D\u4E2D"
  };
  var warnings = {
    LOW_MEMORY: "\u53EF\u7528\u5185\u5B58\u4E0D\u8DB3 8 GiB\uFF0C\u5EFA\u8BAE\u5173\u95ED\u9AD8\u5360\u7528\u7A0B\u5E8F\u3002",
    LOW_DISK: "\u5EFA\u8BAE\u9884\u7559 30 GiB \u7A7A\u95F4\u3002",
    NON_ASCII_PATH: "\u8DEF\u5F84\u542B\u4E2D\u6587\u6216\u975E ASCII \u5B57\u7B26\u3002",
    SPACES_IN_PATH: "\u8DEF\u5F84\u542B\u7A7A\u683C\u3002",
    NVIDIA_UNAVAILABLE: "\u672A\u68C0\u6D4B\u5230 NVIDIA \u8BBE\u5907\u6216\u9A71\u52A8\u3002"
  };
  var installing = (state) => ["preflight", "source", "environment", "dependencies", "model", "verify", "uninstalling"].includes(state);
  function warningText(env) {
    const lines = (env?.warnings || []).map((code) => warnings[code] || code);
    if (env?.gpu?.some((g) => Number(g.match(/(\d+)\s*MiB/)?.[1]) <= 6144))
      lines.push("\u663E\u5B58\u7EA6 6 GiB \u6216\u66F4\u5C11\uFF0C\u751F\u6210\u65F6\u5EFA\u8BAE\u5173\u95ED\u5176\u4ED6 GPU \u5E94\u7528\u3002");
    return lines;
  }
  function makeInstaller(React) {
    const { createElement: h } = React;
    const { button: button2, row: row2 } = controls2(React);
    const gib = (n) => (n / 1024 ** 3).toFixed(1) + " GiB";
    return function Installer({ engine, setEngine, run, busy, reload }) {
      const { state, mock, environment: env, progress, error } = engine;
      const picker = window.__dshClosurePet?.selectVoiceDirectory;
      function action(name) {
        return run(async () => {
          let data;
          if (name === "install") {
            if (!confirm(
              mock ? "\u521B\u5EFA\u6A21\u62DF\u5F15\u64CE\uFF1F\u4E0D\u4F1A\u4E0B\u8F7D\u6A21\u578B\uFF0C\u751F\u6210\u7ED3\u679C\u4EC5\u4E3A\u6D4B\u8BD5\u97F3\u3002" : "\u5373\u5C06\u5728 D:\\ClosureVoice \u521B\u5EFA\u72EC\u7ACB Conda \u73AF\u5883\u5E76\u4E0B\u8F7D\u6A21\u578B\u3002\u5EFA\u8BAE\u9884\u7559 30 GiB\uFF0C\u786E\u8BA4\u7EE7\u7EED\uFF1F"
            ))
              return;
            const ticket = mock && picker ? await picker() : void 0;
            if (mock && picker && !ticket) return;
            data = { ticket, consent: true, mock, useDefault: !ticket };
          }
          setEngine(await request("engine/" + name, "POST", data));
        });
      }
      return h(
        "section",
        null,
        row2(
          h("strong", null, mock ? "\u6A21\u62DF\u5F15\u64CE \xB7 \u4EC5\u6D4B\u8BD5\u97F3" : "CosyVoice2 \xB7 Conda"),
          stages[state] || "\u68C0\u6D4B\u4E2D",
          button2("\u5237\u65B0\u72B6\u6001", () => run(reload), busy)
        ),
        h("progress", { value: state === "ready" ? 100 : progress || 0, max: 100 }),
        env && h(
          "article",
          null,
          `${env.platform} / ${env.arch} \xB7 ${env.cpu}`,
          h("p", null, `\u53EF\u7528\u5185\u5B58 ${gib(env.availableMemory)} \xB7 \u78C1\u76D8\u5269\u4F59 ${gib(env.freeBytes)}`),
          ...(env.gpu || []).map((g) => h("p", { key: g }, g)),
          ...warningText(env).map((w) => h("p", { key: w, className: "cv-warn" }, w))
        ),
        error && h("p", { className: "cv-warn" }, error),
        h(
          "p",
          null,
          mock ? picker ? "\u5B89\u88C5\u65F6\u5C06\u8BF7\u6C42\u76EE\u5F55\u6388\u6743\u3002" : "\u5BBF\u4E3B\u672A\u63D0\u4F9B\u76EE\u5F55\u9009\u62E9\u5668\uFF0C\u6A21\u62DF\u5B89\u88C5\u4F7F\u7528 DSH \u7528\u6237\u76EE\u5F55\uFF0C\u4E0D\u4E0B\u8F7D\u6A21\u578B\u3002" : "\u56FA\u5B9A\u4F4D\u7F6E D:\\ClosureVoice \xB7 \u6BCF\u6B21\u751F\u6210\u540E\u91CA\u653E\u663E\u5B58\u3002"
        ),
        row2(
          state === "absent" && button2("\u5F00\u59CB\u5B89\u88C5", () => action("install"), busy, "primary"),
          installing(state) && state !== "uninstalling" && button2("\u6682\u505C / \u53D6\u6D88", () => action("cancel"), busy),
          ["paused", "failed"].includes(state) && button2(state === "paused" ? "\u7EE7\u7EED\u5B89\u88C5" : "\u91CD\u8BD5", () => action("retry"), busy),
          mock && ["paused", "failed", "ready"].includes(state) && button2(
            "\u5378\u8F7D\u6A21\u62DF\u5F15\u64CE",
            () => run(async () => {
              if (confirm("\u4EC5\u6E05\u7406\u6A21\u62DF\u5F15\u64CE\uFF0C\u4FDD\u7559\u6B63\u5F0F\u8BED\u97F3\uFF1F")) setEngine(await request("engine", "DELETE"));
            }),
            busy
          )
        )
      );
    };
  }

  // assets/src/ui/voice/manager.js
  var labels = {
    queued: "\u6392\u961F\u4E2D",
    running: "\u6B63\u5728\u751F\u6210",
    cancelled: "\u5DF2\u53D6\u6D88",
    timeout: "\u751F\u6210\u8D85\u65F6",
    candidate: "\u5019\u9009\u97F3\u9891",
    saved: "\u5DF2\u7ED1\u5B9A",
    failed: "\u751F\u6210\u5931\u8D25"
  };
  var active = (j) => ["queued", "running"].includes(j.state);
  var tabs = { make: "\u751F\u6210\u8BED\u97F3", refs: "\u53C2\u8003\u7D20\u6750", clips: "\u8BED\u97F3\u5E93", engine: "\u5F15\u64CE\u8BBE\u7F6E" };
  var sessionKey = "dsh-closure-voice-jobs";
  var style = `
.cv-studio{box-sizing:border-box;width:min(660px,94vw);max-height:88vh;padding:18px;color:#e3edf1;background:#182332;border:2px solid #819bb1;box-shadow:5px 5px 0 #101822;font:14px/1.65 'Ark Pixel',monospace;overflow:auto;overflow-wrap:anywhere;color-scheme:dark}
.cv-studio::backdrop{background:#091321ab}.cv-studio .cv-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.cv-studio strong{font-size:16px;color:#99ead6}.cv-studio small,.cv-studio p{color:#b1c4d3;margin:6px 0}.cv-studio .cv-warn{color:#ffd28a}
.cv-studio button,.cv-studio select,.cv-studio textarea,.cv-studio input:not([type=checkbox]){font:inherit;max-width:100%;box-sizing:border-box;padding:5px 9px;background:#233447;color:inherit;border:1px solid #567085;border-radius:0;min-width:0}
.cv-studio button{box-shadow:0 2px #0b1421;cursor:pointer}.cv-studio button:hover:not(:disabled),.cv-studio button.primary{color:#102d32;background:#81dfc8;border-color:#abf5e3}
.cv-studio button:disabled{opacity:.5;cursor:default}.cv-studio article{border-top:1px dashed #556d82;padding:12px 0 2px;margin-top:10px}
.cv-studio textarea,.cv-studio progress{width:100%;accent-color:#81dfc8}.cv-studio audio{max-width:100%;height:34px}.cv-studio input[type=range]{flex:1;accent-color:#ffc670}
.cv-studio .cv-tabs{background:#182332;box-shadow:none;margin-bottom:16px;border-bottom:2px solid #43586d;padding-bottom:10px}.cv-studio h4{margin:16px 0 4px}`;
  function makeManager(React) {
    const { createElement: h, useState, useRef, useEffect } = React;
    const { button: button2, row: row2, language, player } = controls2(React);
    const Editor = makeEditor(React), References = makeReferences(React), Installer = makeInstaller(React);
    return function Manager({ initial, close, api }) {
      const dialog = useRef(null);
      const dropZone = useRef(null);
      const [tab, setTab] = useState(initial ? "make" : "engine");
      const [engine, setEngine] = useState({}), [refs, setRefs] = useState([]), [clips, setClips] = useState({});
      const [line, setLine] = useState(initial), [lang, setLang] = useState("zh"), [ja, setJa] = useState("");
      const [verifiedId, setVerifiedId] = useState(null);
      const [refId, setRefId] = useState(""), [jobs, setJobs] = useState([]), [edit, setEdit] = useState(null);
      const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
      const error = (e) => setMessage(e.message || "\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002");
      const loadEngine = async () => setEngine(await request("engine"));
      const loadRefs = async () => setRefs(await request("references"));
      const loadClips = async () => setClips(await request("manifest.json"));
      async function run(fn) {
        if (busy) return;
        setBusy(true);
        setMessage("");
        try {
          await fn();
        } catch (e) {
          error(e);
        } finally {
          setBusy(false);
        }
      }
      async function saved() {
        await Promise.all([api.refreshVoice(), loadClips()]);
        setMessage("\u5DF2\u66F4\u65B0\uFF0C\u4E0B\u4E00\u6B21\u64AD\u653E\u7ACB\u5373\u751F\u6548\u3002");
      }
      function update(job) {
        setJobs((old) => [job, ...old.filter((j) => j.id !== job.id)].slice(0, 16));
      }
      useEffect(() => {
        if (initial && initial === line && clips[initial]?.textJa)
          setJa((previous) => previous || clips[initial].textJa);
      }, [initial, clips]);
      useEffect(() => {
        const node = dialog.current;
        node.showModal();
        const releaseDrag = guardVoiceDrag(node, dropZone);
        let live = true;
        Promise.all([loadEngine(), loadRefs(), loadClips()]).catch(error);
        try {
          const ids = JSON.parse(sessionStorage.getItem(sessionKey) || "[]");
          for (const id of ids.slice(0, 16))
            request("jobs/" + id).then((job) => {
              if (live) update(job);
            }).catch(() => {
            });
        } catch {
        }
        return () => {
          live = false;
          releaseDrag();
          node.close();
        };
      }, []);
      useEffect(() => {
        try {
          if (jobs.length)
            sessionStorage.setItem(
              sessionKey,
              JSON.stringify(jobs.filter((j) => active(j) || j.state === "candidate").map((j) => j.id))
            );
        } catch {
        }
        if (!jobs.some(active) && !installing(engine.state)) return;
        let live = true;
        const timer = setInterval(async () => {
          try {
            if (installing(engine.state)) {
              const next = await request("engine");
              if (live) setEngine(next);
            }
            const results = await Promise.all(
              jobs.filter(active).map(async (j) => {
                try {
                  return await request("jobs/" + j.id);
                } catch (e) {
                  if (e.status === 404) return { ...j, state: "failed", error: e.message };
                  throw e;
                }
              })
            );
            if (live && results.length)
              setJobs((old) => old.map((j) => active(j) ? results.find((r) => r.id === j.id) || j : j));
          } catch (e) {
            if (live) error(e);
          }
        }, 1e3);
        return () => {
          live = false;
          clearInterval(timer);
        };
      }, [jobs, engine.state]);
      const choices = refs.filter((r) => r.lang === lang);
      const selected = choices.find((r) => r.id === refId) || choices[0];
      const go = (name) => {
        setTab(name);
        setMessage("");
        dialog.current.scrollTop = 0;
      };
      function configure(text, code, translation = "") {
        setLine(text);
        setLang(code);
        setJa(translation);
        go("make");
      }
      function submit(textZh, code, textJa, referenceId, useTranscript) {
        return run(async () => {
          dialog.current.scrollTop = 0;
          if (engine.state !== "ready") throw Error("\u5F15\u64CE\u672A\u5C31\u7EEA\uFF0C\u8BF7\u5148\u67E5\u770B\u5F15\u64CE\u8BBE\u7F6E\u3002");
          if (!refs.some((r) => r.id === referenceId && r.lang === code)) {
            configure(textZh, code, textJa);
            throw Error("\u539F\u53C2\u8003\u7D20\u6750\u4E0D\u53EF\u7528\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u7D20\u6750\u540E\u751F\u6210\u3002");
          }
          if (code === "ja" && !textJa) throw Error("\u8BF7\u5148\u586B\u5199\u65E5\u6587\u8BD1\u6587\u3002");
          setMessage("\u6B63\u5728\u63D0\u4EA4\u751F\u6210\u4EFB\u52A1\u2026");
          const job = await request("jobs", "POST", {
            textZh,
            textJa,
            lang: code,
            referenceId,
            useTranscript,
            mock: engine.mock
          });
          update(job);
          setMessage("\u5DF2\u63D0\u4EA4\u65B0\u4EFB\u52A1\uFF1A" + langName(code) + " \xB7 " + textZh);
        });
      }
      function submitCurrent() {
        return submit(line, lang, ja.trim(), selected?.id, verifiedId === selected?.id);
      }
      function retryButton(job) {
        const current2 = job.textZh === line && job.lang === lang;
        const pending = jobs.some((other) => active(other) && other.textZh === job.textZh && other.lang === job.lang);
        return button2(
          pending ? "\u751F\u6210\u4E2D\u2026" : "\u91CD\u65B0\u751F\u6210",
          () => current2 ? submitCurrent() : submit(job.textZh, job.lang, job.textJa || "", job.referenceId, job.useTranscript === true),
          busy || pending
        );
      }
      function make() {
        return h(
          "section",
          null,
          h("strong", null, line || "\u8BF7\u5728\u5BF9\u8BDD\u6C60\u7684\u53F0\u8BCD\u65C1\u70B9\u51FB\u300C\u751F\u6210 AI \u8BED\u97F3\u300D"),
          h("p", null, "\u540C\u4E00\u4E2D\u6587\u539F\u6587\u5171\u4EAB\u7ED1\u5B9A\u3002\u66F4\u6539\u53F0\u8BCD\u4E0D\u4F1A\u81EA\u52A8\u5220\u9664\u65E7\u8BED\u97F3\u3002"),
          row2(
            language(lang, setLang),
            h(
              "select",
              { value: selected?.id || "", "aria-label": "\u53C2\u8003\u7D20\u6750", onChange: (e) => setRefId(e.target.value) },
              !selected && h("option", { value: "" }, "\u6682\u65E0\u540C\u8BED\u8A00\u53C2\u8003\u7D20\u6750"),
              ...choices.map((r) => h("option", { key: r.id, value: r.id }, r.transcript.slice(0, 36)))
            ),
            button2("\u5BFC\u5165\u7D20\u6750", () => go("refs"))
          ),
          selected && !engine.mock && h(
            "label",
            null,
            h("input", {
              type: "checkbox",
              checked: verifiedId === selected.id,
              onChange: (e) => setVerifiedId(e.target.checked ? selected.id : null)
            }),
            " \u4F7F\u7528\u9010\u5B57\u7A3F\uFF08Zero-shot\uFF09\uFF1A\u97F3\u5B57\u8BED\u8A00\u4E00\u81F4\u4E14\u9010\u5B57\u6821\u5BF9\u540E\u52FE\u9009\uFF0C\u8BED\u6C14\u66F4\u50CF\u89D2\u8272\uFF1B\u82E5\u662F\u8BD1\u6587/\u8DE8\u8BED\u79CD\u8BF7\u4FDD\u6301\u4E0D\u52FE\u9009\u3002"
          ),
          h("textarea", {
            placeholder: "\u65E5\u6587\u8BD1\u6587\uFF08\u751F\u6210\u65E5\u8BED\u65F6\u5FC5\u586B\uFF09",
            value: ja,
            maxLength: 2e3,
            onChange: (e) => setJa(e.target.value)
          }),
          row2(
            button2(
              engine.mock ? "\u751F\u6210\u6A21\u62DF\u6D4B\u8BD5\u97F3" : "\u751F\u6210 AI \u8BED\u97F3",
              submitCurrent,
              busy || !line || !selected || engine.state !== "ready" || lang === "ja" && !ja.trim(),
              "primary"
            ),
            engine.state !== "ready" ? button2("\u67E5\u770B\u5F15\u64CE\u72B6\u6001", () => go("engine")) : h("small", null, engine.mock ? "\u6A21\u62DF\u6A21\u5F0F\u4E0D\u751F\u6210\u89D2\u8272\u4EBA\u58F0" : "\u6309\u9700\u52A0\u8F7D\uFF0C\u53EF\u80FD\u9700\u8981 1\u20132 \u5206\u949F")
          ),
          ...jobs.map(
            (j) => h(
              "article",
              { key: j.id },
              row2(h("strong", null, labels[j.state]), langName(j.lang) + " \xB7 " + j.textZh),
              j.textJa && h("p", null, j.textJa),
              j.error,
              active(j) && h("progress", { max: 100, value: j.progress }),
              row2(
                j.state === "candidate" && player(`jobs/${j.id}/audio`),
                j.state === "candidate" && retryButton(j),
                j.state === "candidate" && button2(
                  "\u786E\u8BA4\u4FDD\u5B58\u5E76\u7ED1\u5B9A",
                  () => run(async () => {
                    update(await request("clips", "PUT", { jobId: j.id }));
                    await saved();
                  }),
                  busy,
                  "primary"
                ),
                active(j) || j.state === "candidate" ? button2(
                  active(j) ? "\u53D6\u6D88\u4EFB\u52A1" : "\u653E\u5F03\u5019\u9009",
                  () => run(async () => update(await request("jobs/" + j.id, "DELETE"))),
                  busy
                ) : retryButton(j)
              )
            )
          )
        );
      }
      function library() {
        return h(
          "section",
          null,
          row2(
            h("strong", null, "\u5DF2\u7ED1\u5B9A\u7684\u81EA\u5B9A\u4E49\u8BED\u97F3"),
            button2("\u5237\u65B0", () => run(loadClips))
          ),
          !Object.keys(clips).length && "\u6682\u65E0\u8BED\u97F3\u3002\u8BF7\u4ECE\u53F0\u8BCD\u65C1\u53D1\u8D77\u751F\u6210\uFF0C\u8BD5\u542C\u540E\u786E\u8BA4\u7ED1\u5B9A\u3002",
          ...Object.entries(clips).flatMap(
            ([textZh, entry]) => ["zh", "ja"].filter((code) => entry[code]).map((code) => {
              const clip = { textZh, lang: code, previous: entry[code] };
              function change(restore2) {
                if (!confirm(restore2 ? "\u6062\u590D\u7B2C\u4E00\u6B21\u4FDD\u5B58\u7684\u539F\u58F0\uFF1F" : "\u5220\u9664\u8BE5\u8BED\u8A00\u7684\u8BED\u97F3\u53CA\u5176\u539F\u58F0\u5907\u4EFD\uFF1F")) return;
                run(async () => {
                  await request(restore2 ? "clips/rollback" : "clips", restore2 ? "POST" : "DELETE", clip);
                  await saved();
                });
              }
              return h(
                "article",
                { key: clip.previous },
                langName(code) + " \xB7 " + textZh,
                row2(
                  player("audio/" + clip.previous),
                  button2("\u91CD\u65B0\u751F\u6210\u2026", () => configure(textZh, code, entry.textJa), busy),
                  button2("\u7F16\u8F91\u526A\u5207", () => {
                    setMessage("");
                    setEdit(clip);
                  }),
                  button2("\u6062\u590D\u539F\u58F0", () => change(true), busy),
                  button2("\u5220\u9664", () => change(false), busy)
                )
              );
            })
          )
        );
      }
      const shared = { run, busy };
      return h(
        "dialog",
        {
          ref: dialog,
          className: "cv-studio",
          "aria-label": "\u8BED\u97F3\u5DE5\u4F5C\u53F0",
          onCancel: (e) => {
            e.preventDefault();
            if (!busy) close();
          }
        },
        h("style", null, style),
        row2(h("strong", { style: { flex: 1 } }, "\u25A4  \u8BED\u97F3\u5DE5\u4F5C\u53F0"), button2("\u5173\u95ED \xD7", close, busy)),
        !edit && h(
          "div",
          { className: "cv-row cv-tabs", role: "group", "aria-label": "\u8BED\u97F3\u5DE5\u4F5C\u53F0\u5BFC\u822A" },
          ...Object.entries(tabs).map(
            ([key, label]) => h(
              "button",
              {
                key,
                type: "button",
                className: tab === key ? "primary" : "",
                disabled: busy,
                onClick: () => go(key)
              },
              label
            )
          )
        ),
        message && h("p", { role: "status", className: "cv-warn" }, message),
        edit ? h(Editor, { ...shared, clip: edit, saved, close: () => setEdit(null) }) : tab === "make" ? make() : tab === "clips" ? library() : tab === "refs" ? h(References, {
          ...shared,
          refs,
          dropZone,
          reload: loadRefs,
          choose: (r) => {
            setLang(r.lang);
            setRefId(r.id);
            go("make");
          }
        }) : h(Installer, { ...shared, engine, setEngine, reload: loadEngine })
      );
    };
  }

  // assets/src/ui/settings-page.js
  var STATE_GROUPS = [
    ["idle", "\u95F2\u65F6\u968F\u673A"],
    ["sadIdle", "\u60B2\u4F24\u65F6\u968F\u673A"],
    ["thinkIdle", "\u601D\u8003\u65F6\u968F\u673A"]
  ];
  var EVENT_GROUPS = [
    ["credited", "\u5230\u8D26"],
    ["peakTime", "\u5CF0\u65F6"],
    ["valleyTime", "\u8C37\u65F6"],
    ["lowBalance", "\u4F59\u989D\u4E0D\u8DB3"],
    ["turnInterrupted", "\u5BF9\u8BDD\u4E2D\u65AD"],
    ["error", "\u51FA\u9519"],
    ["toolSuccess", "\u5DE5\u5177\u6210\u529F"],
    ["turnEnd", "\u672C\u8F6E\u7ED3\u675F"]
  ];
  var INTERACT_GROUPS = [
    ["interact", "\u901A\u7528\u6C60"],
    ["interactIdle", "\u95F2\u65F6\u4EA4\u4E92"],
    ["interactSadIdle", "\u60B2\u4F24\u65F6\u4EA4\u4E92"],
    ["interactThinkIdle", "\u601D\u8003\u65F6\u4EA4\u4E92"]
  ];
  function makeSettingsSection(React) {
    const h = React.createElement;
    const Manager = makeManager(React);
    const ScheduleEditor = makeScheduleEditor(React);
    function Field(props) {
      return h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 12, margin: "10px 0" } },
        h("span", { style: { width: 150, color: "var(--dsh-text-2, #666)" } }, props.label),
        h("input", {
          type: "number",
          value: props.value,
          min: props.min,
          step: props.step || 1,
          onChange: (e) => props.onChange(Number(e.target.value)),
          style: { width: 140, padding: "6px 8px", borderRadius: 6, border: "1px solid var(--dsh-border, #ccc)", background: "transparent", color: "inherit" }
        }),
        props.hint ? h("span", { style: { fontSize: 12, opacity: 0.65 } }, props.hint) : null
      );
    }
    function Toggle(props) {
      return h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 12, margin: "10px 0" } },
        h("span", { style: { width: 150, color: "var(--dsh-text-2, #666)" } }, props.label),
        h("input", {
          type: "checkbox",
          checked: !!props.value,
          onChange: (e) => props.onChange(e.target.checked),
          style: { width: 16, height: 16, cursor: "pointer" }
        }),
        props.hint ? h("span", { style: { fontSize: 12, opacity: 0.65 } }, props.hint) : null
      );
    }
    function DesktopWindowField() {
      var hook = React.useState({ running: false, busy: false, loading: true, error: "", electron: null });
      var st = hook[0];
      var setSt = hook[1];
      function patch2(next) {
        setSt(Object.assign({}, st, next));
      }
      function refresh() {
        if (typeof fetch !== "function") return;
        fetch(PREFIX + "/desktop/health", { cache: "no-store" }).then(function(r) {
          return r.ok ? r.json() : null;
        }).then(function(j) {
          var d = j && j.desktop;
          patch2({ loading: false, running: !!(d && d.running), electron: d && d.electron, error: d && d.lastError || "" });
        }).catch(function() {
          patch2({ loading: false });
        });
      }
      if (React.useEffect) {
        React.useEffect(function() {
          refresh();
          var t = setInterval(refresh, 4e3);
          return function() {
            clearInterval(t);
          };
        }, []);
      }
      function act(which) {
        patch2({ busy: true, error: "" });
        fetch(PREFIX + "/desktop/" + which, { method: "POST" }).then(function(r) {
          return r.json().catch(function() {
            return {};
          }).then(function(j) {
            return { ok: r.ok, j };
          });
        }).then(function(res) {
          var j = res.j || {};
          if (!res.ok || j.ok === false) {
            patch2({ busy: false, error: j.error || "\u64CD\u4F5C\u5931\u8D25" });
            return;
          }
          refresh();
          setTimeout(function() {
            patch2({ busy: false });
          }, 700);
        }).catch(function(e) {
          patch2({ busy: false, error: String(e && e.message || e) });
        });
      }
      var statusText = st.loading ? "\u68C0\u6D4B\u4E2D\u2026" : st.running ? "\u526F\u7A97\u8FD0\u884C\u4E2D\uFF08\u7CFB\u7EDF\u7F6E\u9876\uFF09" : "\u526F\u7A97\u672A\u5F00\u542F";
      return h(
        "div",
        { style: { margin: "14px 0", padding: "10px 12px", border: "1px solid var(--dsh-border, #ccc)", borderRadius: 8 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" } },
          h(
            "div",
            null,
            h("strong", { style: { fontSize: 14 } }, "\u684C\u9762\u526F\u7A97\uFF08\u79BB\u5F00 DSH \u4E5F\u663E\u793A\uFF09"),
            h("div", { style: { fontSize: 12, opacity: 0.7, marginTop: 2 } }, statusText + (st.electron ? "" : " \xB7 \u672A\u627E\u5230 Electron \u8FD0\u884C\u65F6")),
            st.error ? h("div", { style: { fontSize: 12, color: "#c0392b", marginTop: 4 } }, st.error) : null
          ),
          h(
            "span",
            { style: { display: "inline-flex", gap: 8 } },
            h("button", { type: "button", disabled: st.busy || st.running, onClick: function() {
              act("start");
            }, style: { padding: "4px 12px", borderRadius: 6, border: "1px solid var(--dsh-border, #bbb)", background: "transparent", color: "inherit", cursor: "pointer" } }, "\u5F00\u542F\u526F\u7A97"),
            h("button", { type: "button", disabled: st.busy || !st.running, onClick: function() {
              act("stop");
            }, style: { padding: "4px 12px", borderRadius: 6, border: "1px solid var(--dsh-border, #bbb)", background: "transparent", color: "inherit", cursor: "pointer" } }, "\u5173\u95ED")
          )
        ),
        h("div", { style: { fontSize: 12, opacity: 0.6, marginTop: 6 } }, "\u72EC\u7ACB\u7F6E\u9876\u900F\u660E\u7A97\uFF0C\u53EF\u5728\u4EFB\u610F\u5E94\u7528\u4E0A\u65B9\u663E\u793A\uFF1B\u4E0E\u4E0A\u65B9\u201C\u542F\u7528\u684C\u5BA0\u201D\uFF08DSH \u7F51\u9875\u5185\uFF09\u4E92\u4E0D\u5F71\u54CD\u3002")
      );
    }
    function ListEditor(props) {
      const list = Array.isArray(props.value) ? props.value : [];
      const update = (next) => props.onChange(next);
      return h(
        "div",
        { style: { margin: "14px 0 18px" } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 } },
          h("strong", null, props.title),
          h("button", {
            type: "button",
            disabled: list.length >= 40,
            onClick: () => update(list.concat("")),
            style: { border: "1px solid var(--dsh-border, #bbb)", background: "transparent", color: "inherit", borderRadius: 6, cursor: "pointer", padding: "2px 8px" }
          }, "+")
        ),
        list.length === 0 ? h("div", { style: { fontSize: 12, opacity: 0.6 } }, "\u7A7A\uFF0C\u4E0D\u663E\u793A\u901A\u77E5") : null,
        list.map((text, i) => h(
          "div",
          { key: i, style: { display: "flex", gap: 6, marginBottom: 4 } },
          h("input", {
            value: text,
            placeholder: "\u8F93\u5165\u4E00\u6761\u5BF9\u8BDD",
            onChange: (e) => {
              const next = list.slice();
              next[i] = e.target.value;
              update(next);
            },
            maxLength: 200,
            style: { flex: 1, minWidth: 0, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--dsh-border, #ccc)", background: "transparent", color: "inherit" }
          }),
          h("button", {
            type: "button",
            disabled: !text.trim(),
            onClick: () => props.openVoice(text.trim().slice(0, 200)),
            style: { cursor: "pointer", background: "transparent", color: "inherit", border: "1px solid var(--dsh-border,#888)", borderRadius: 4 }
          }, "\u751F\u6210 AI \u8BED\u97F3"),
          h("button", {
            type: "button",
            onClick: () => update(list.filter((_, j) => j !== i)),
            style: { border: "1px solid var(--dsh-border, #bbb)", background: "transparent", color: "inherit", borderRadius: 6, cursor: "pointer", padding: "2px 8px" }
          }, "\u2212")
        ))
      );
    }
    return function SettingsSection({ close }) {
      const [voiceLine, setVoiceLine] = React.useState(null);
      const api = window.__dshClosurePet;
      const [settings2, setSettings] = React.useState(function() {
        const base2 = api && api.settings ? api.settings : {};
        return Object.assign({}, SETTINGS_DEFAULTS, base2, {
          dialogues: Object.assign({}, dialogues_default, base2.dialogues || {})
        });
      });
      if (React.useEffect) {
        React.useEffect(function() {
          let alive = true;
          Promise.all([
            fetch(PREFIX + "/config", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null),
            fetch(PREFIX + "/assets/src/config/dialogues.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null)
          ]).then(([cfg, file]) => {
            if (!alive) return;
            const host = cfg && cfg.settings || {};
            const dialogues = Object.assign({}, dialogues_default, file || {}, host.dialogues || {});
            setSettings(Object.assign({}, SETTINGS_DEFAULTS, host, {
              dialogues
            }));
          });
          return function() {
            alive = false;
          };
        }, []);
      }
      function patch(next, payload = next) {
        setSettings(Object.assign({}, settings2, next));
        if (api && api.setSettings) {
          api.setSettings(next, false);
        }
        fetch(PREFIX + "/config", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: payload })
        }).catch(function() {
        });
      }
      function patchDialogue(key, value) {
        const dialogues = Object.assign({}, settings2.dialogues || {});
        dialogues[key] = value;
        patch({ dialogues }, { dialogues: { [key]: value } });
      }
      if (!api) {
        return h("div", { style: { padding: 24, opacity: 0.7 } }, "\u684C\u5BA0\u8FD8\u5728\u542F\u52A8\uFF0C\u8BF7\u7A0D\u540E\u518D\u6253\u5F00\u8BBE\u7F6E\u3002");
      }
      return h(
        "div",
        { style: { padding: "8px 4px 32px", maxWidth: 720 } },
        h("h2", { style: { margin: "0 0 4px", fontSize: 20 } }, "\u53EF\u9732\u5E0C\u5C14\u684C\u5BA0"),
        h("p", { style: { margin: "0 0 18px", opacity: 0.65, fontSize: 13 } }, "\u4F4E\u9891\u914D\u7F6E\u3002\u5927\u5C0F\u3001\u900F\u660E\u5EA6\u3001\u6C14\u6CE1\u6837\u5F0F\u4ECD\u5728\u53F3\u952E\u9762\u677F\u91CC\u3002"),
        h("h3", { style: { margin: "0 0 4px", fontSize: 16 } }, "\u684C\u5BA0"),
        h(Toggle, {
          label: "\u542F\u7528\u684C\u5BA0",
          value: settings2.enabled !== false,
          onChange: (v) => patch({ enabled: v }),
          hint: "\u5173\u6389\u540E\u9690\u85CF DSH \u7A97\u53E3\u5185\u7684\u684C\u5BA0\u4E0E\u6C14\u6CE1\uFF0C\u4FDD\u7559\u8BBE\u7F6E"
        }),
        h(DesktopWindowField, null),
        h("button", { type: "button", onClick: () => setVoiceLine(""), style: { background: "#203646", color: "#99ead6", border: "2px solid #55788a", padding: "7px 12px", cursor: "pointer" } }, "\u25A4  \u8BED\u97F3\u5DE5\u4F5C\u53F0"),
        h("p", { style: { fontSize: 12, opacity: 0.72 } }, "\u7BA1\u7406\u5F15\u64CE\u3001\u53C2\u8003\u7D20\u6750\u4E0E\u5DF2\u4FDD\u5B58\u8BED\u97F3\u3002\u4E0B\u65B9\u6BCF\u6761\u53F0\u8BCD\u5747\u53EF\u5355\u72EC\u9009\u914D\u58F0\u97F3\u3002"),
        voiceLine !== null && h(Manager, { initial: voiceLine, api, close: () => setVoiceLine(null) }),
        h("h3", { style: { margin: "0 0 4px", fontSize: 16 } }, "\u6C14\u6CE1\u5185\u5BB9"),
        h(Toggle, {
          label: "\u663E\u793A\u65F6\u95F4\u4E0E\u5012\u8BA1\u65F6",
          value: settings2.bubbleClock !== false,
          onChange: (v) => patch({ bubbleClock: v }),
          hint: "\u65E5\u671F\u3001\u661F\u671F\u3001\u5F53\u524D\u65F6\u95F4\u4E0E\u8DDD\u4E0B\u73ED\u8FD8\u6709\u591A\u4E45\uFF1B\u5173\u6389\u540E\u9000\u56DE\u4F59\u989D\u8D26\u5355"
        }),
        h(ScheduleEditor, { settings: settings2, patch }),
        h(Field, {
          label: "\u4F59\u989D\u4E0D\u8DB3\u9608\u503C",
          value: settings2.lowThreshold === void 0 ? SETTINGS_DEFAULTS.lowThreshold : settings2.lowThreshold,
          min: 0,
          step: 1,
          onChange: (v) => patch({ lowThreshold: v }),
          hint: "\u5143"
        }),
        h(Field, {
          label: "\u95F2\u65F6\u5BF9\u8BDD\u95F4\u9694",
          value: settings2.idleChatterMinutes === void 0 ? SETTINGS_DEFAULTS.idleChatterMinutes : settings2.idleChatterMinutes,
          min: 0,
          step: 1,
          onChange: (v) => patch({ idleChatterMinutes: v }),
          hint: "\u5206\u949F\uFF1B0 = \u5173\u95ED"
        }),
        h(Field, {
          label: "\u95F2\u65F6\u5BF9\u8BDD\u89E6\u53D1\u6982\u7387",
          value: Math.round((settings2.idleChatterChance === void 0 ? SETTINGS_DEFAULTS.idleChatterChance : settings2.idleChatterChance) * 100),
          min: 0,
          step: 5,
          onChange: (v) => patch({ idleChatterChance: Math.min(1, Math.max(0, v / 100)) }),
          hint: "%"
        }),
        h("h3", { style: { margin: "26px 0 4px", fontSize: 16 } }, "\u95F2\u65F6\u5BF9\u8BDD\u6C60"),
        STATE_GROUPS.map(([key, title]) => h(ListEditor, {
          key,
          title,
          openVoice: setVoiceLine,
          value: settings2.dialogues && settings2.dialogues[key] || [],
          onChange: (v) => patchDialogue(key, v)
        })),
        h("h3", { style: { margin: "26px 0 4px", fontSize: 16 } }, "\u70B9\u51FB\u4EA4\u4E92\u5BF9\u8BDD\u6C60"),
        h("p", { style: { margin: "0 0 8px", opacity: 0.62, fontSize: 12 } }, "\u6BCF\u6B21\u70B9\u51FB\u4ECE\u300C\u901A\u7528\u6C60 + \u5F53\u524D\u72B6\u6001\u6C60\u300D\u4E2D\u62BD\u53D6\uFF1B\u4E09\u79CD\u72B6\u6001\u5404\u6709\u4E00\u4EFD\u72EC\u7ACB\u7684\u95F2\u65F6\u5BF9\u8BDD\u6C60\u3002"),
        INTERACT_GROUPS.map(([key, title]) => h(ListEditor, {
          key,
          title,
          openVoice: setVoiceLine,
          value: settings2.dialogues && settings2.dialogues[key] || [],
          onChange: (v) => patchDialogue(key, v)
        })),
        h("h3", { style: { margin: "26px 0 4px", fontSize: 16 } }, "\u7279\u6B8A\u4E8B\u4EF6\u5BF9\u8BDD\u6C60"),
        EVENT_GROUPS.map(([key, title]) => h(ListEditor, {
          key,
          title,
          openVoice: setVoiceLine,
          value: settings2.dialogues && settings2.dialogues[key] || [],
          onChange: (v) => patchDialogue(key, v)
        })),
        h(
          "div",
          { style: { marginTop: 24 } },
          h("button", {
            type: "button",
            onClick: close,
            style: { padding: "8px 16px", borderRadius: 8, border: "1px solid var(--dsh-border, #bbb)", background: "transparent", color: "inherit", cursor: "pointer" }
          }, "\u5173\u95ED")
        )
      );
    };
  }

  // assets/src/client-entry.js
  function makeFactory() {
    return function factory(require2) {
      var React = require2("react");
      var current2 = null;
      var getPendingInteractions;
      function PetLayer() {
        var ref = React.useRef(null);
        React.useEffect(function() {
          var node = ref.current;
          if (!node) return;
          var mountEl = document.createElement("div");
          mountEl.id = "dsh-closure-pet-mount";
          mountEl.style.cssText = "display:contents";
          node.appendChild(mountEl);
          current2 = startPet(mountEl, getPendingInteractions);
          return function() {
            var dispose = current2;
            current2 = null;
            if (typeof dispose === "function") {
              try {
                dispose();
              } catch (err) {
              }
            }
            if (mountEl.parentNode) mountEl.parentNode.removeChild(mountEl);
          };
        }, []);
        return React.createElement("div", {
          ref,
          style: { position: "fixed", left: 0, top: 0, width: 0, height: 0, overflow: "visible", pointerEvents: "none" }
        });
      }
      const SettingsSection = makeSettingsSection(React);
      return {
        inject: ["slots"],
        apply(ctx) {
          getPendingInteractions = function() {
            var uiSession = typeof ctx.get === "function" ? ctx.get("uiSession") : ctx.uiSession;
            return uiSession?.pendingInteractions?.getSnapshot();
          };
          ctx.slots.inject("shell.overlay", function() {
            return ctx.slots.register({
              name: "shell.overlay",
              id: "dsh-closure-pet",
              order: 100
            }, PetLayer);
          });
          ctx.slots.inject("settings.section", function() {
            return ctx.slots.register({
              name: "settings.section",
              id: "dsh-closure-pet",
              order: 50,
              label: "\u53EF\u9732\u5E0C\u5C14\u684C\u5BA0"
            }, SettingsSection);
          });
        }
      };
    };
  }
  window.__ModuleLoader__.load({
    id: "dsh-closure-pet",
    factory: makeFactory()
  });
})();
