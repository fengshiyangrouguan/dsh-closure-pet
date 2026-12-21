import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from './store.js';
import { createHardwareSampler } from './hardware.js';
import { SCHEMA_VERSION, URL_PREFIX, HARDWARE_PATH, normalizeSettings } from '../../assets/src/shared/protocol.js';
import { startStageInjector } from './stage_injector.mjs';
import {
  installEpipeGuard,
  loopbackFetch,
  startHostWatchdog,
  startSelfReloadWatcher,
} from './host_utils.mjs';

installEpipeGuard(process);

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = resolve(HERE, '..', '..', 'assets');
const PLUGIN_NAME = 'agy-closure-pet';

const CONTENT_TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.atlas': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.ogg': 'audio/ogg',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function statusPage(info) {
  return `<!doctype html><meta charset="utf-8"><title>Closure Pet</title>
<style>
body{font:14px system-ui;margin:20px;color:#222}h3{margin:18px 0 6px}code{background:#8882;padding:2px 5px;border-radius:4px}
select,input[type=number],textarea,button{font:inherit;padding:4px 8px;border-radius:6px;border:1px solid #8886;background:transparent;color:inherit}
textarea{width:100%;box-sizing:border-box;min-height:64px}.row{margin:8px 0}.dim{opacity:.65;font-size:12px}
@media (prefers-color-scheme:dark){body{color:#ddd}}
</style>
<h2>可露希尔桌宠 · Closure Pet</h2>
<p>状态：<b id="s">…</b></p>
<p class="dim">桌宠已注入 Antigravity 主窗口。<b>右键桌宠</b>打开面板（尺寸、气泡、音效、挂牌等）。</p>
<div class="row"><label><input type="checkbox" id="en"> 显示桌宠</label></div>
<h3>额度显示</h3>
<div class="row">统计模型：<select id="model"></select> <span class="dim">自动 = 优先识别当前选中的模型，识别不到则取剩余最少的模型</span></div>
<div class="row" id="q"></div>
<div class="row">额度不足阈值：<input type="number" id="thr" min="0" max="100" step="1" style="width:80px"> %</div>
<h3>台词（每行一条，留空 = 不弹）</h3>
<div id="dlg"></div>
<div class="row"><button id="save">保存并重载桌宠</button> <span id="msg" class="dim"></span></div>
<script>
const base=${JSON.stringify(info.base)}, P=base+'/dsh-closure';
const GROUPS=[['idle','闲时随机'],['sadIdle','额度低时随机'],['thinkIdle','思考时随机'],['lowBalance','额度不足'],['credited','额度刷新'],['turnInterrupted','对话中断'],['interact','点击互动（通用）'],['interactIdle','闲时互动'],['interactSadIdle','额度低时互动'],['interactThinkIdle','思考时互动']];
let built=false;
async function refresh(){try{const r=await (await fetch(P+'/agy-status')).json();
document.getElementById('s').textContent='CDP: '+r.cdp.state+' · 窗口: '+r.cdp.targets+' · agent: '+(r.agentRunning?'运行中':'空闲');
document.getElementById('en').checked=r.enabled;
const sel=document.getElementById('model');
if(document.activeElement!==sel){sel.innerHTML='<option value="auto">自动'+(r.detected?'（当前：'+r.detected+'）':'')+'</option>'+r.models.map(m=>'<option '+(m.label===r.quotaModel?'selected':'')+'>'+m.label+'</option>').join('');if(r.quotaModel==='auto')sel.value='auto';}
document.getElementById('q').textContent=r.quota?(r.quota.label+'：剩余 '+r.quota.total+'%'+(r.quota.resetTime?'，刷新于 '+new Date(r.quota.resetTime).toLocaleString():'')):'额度数据尚未同步';
const thr=document.getElementById('thr'); if(document.activeElement!==thr&&!built)thr.value=r.lowThreshold;
}catch(e){document.getElementById('s').textContent='无法连接 sidecar'}}
async function buildDialogues(){
 const cfg=(await (await fetch(P+'/config')).json()).settings||{};
 const def=await (await fetch(P+'/assets/src/config/dialogues.json')).json();
 const cur=Object.assign({},def,cfg.dialogues||{});
 document.getElementById('dlg').innerHTML=GROUPS.map(([k,l])=>'<div class="row"><b>'+l+'</b><textarea data-k="'+k+'">'+(cur[k]||[]).join('\\n').replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</textarea></div>').join('');
 document.getElementById('thr').value=cfg.lowThreshold??10; built=true;
}
document.getElementById('en').onchange=async e=>{await fetch(P+'/agy-enabled',{method:'POST',body:JSON.stringify({enabled:e.target.checked})});refresh()};
document.getElementById('model').onchange=async e=>{await fetch(P+'/agy-model',{method:'POST',body:JSON.stringify({model:e.target.value})});refresh()};
document.getElementById('save').onclick=async()=>{
 const d={};document.querySelectorAll('#dlg textarea').forEach(t=>{d[t.dataset.k]=t.value.split('\\n').map(x=>x.trim()).filter(Boolean)});
 await fetch(P+'/config',{method:'PUT',body:JSON.stringify({settings:{dialogues:d,lowThreshold:Number(document.getElementById('thr').value)}})});
 const m=document.getElementById('msg');m.textContent='已保存，重载中…';
 await fetch(P+'/agy-enabled',{method:'POST',body:JSON.stringify({enabled:false})});
 await new Promise(r=>setTimeout(r,3500));
 await fetch(P+'/agy-enabled',{method:'POST',body:JSON.stringify({enabled:true})});
 m.textContent='完成';refresh();
};
buildDialogues();refresh();setInterval(refresh,2000);
</script>`;
}

export async function startClosurePetSidecar({
  env = process.env,
  loadSdk = () => import('sidecar_sdk'),
} = {}) {
  const dataDir = path.join(os.homedir(), '.gemini', 'config', PLUGIN_NAME);
  const store = createStore({ dshHome: dataDir });
  await store.loadConfig();
  const { runtime, bump, setWork } = store;
  const hardware = createHardwareSampler({ log: (m) => console.info('[closure-pet] ' + m) });
  const bootedAt = Date.now();
  let enabled = true;

  // ———————— 用户偏好（模型选择） ————————
  const prefsPath = path.join(dataDir, 'prefs.json');
  let prefs = { quotaModel: 'auto' };
  try { prefs = { ...prefs, ...JSON.parse(await fs.readFile(prefsPath, 'utf8')) }; } catch {}
  const savePrefs = () => fs.mkdir(dataDir, { recursive: true }).then(() => fs.writeFile(prefsPath, JSON.stringify(prefs))).catch(() => {});

  // ———————— 额度：GetUserStatus 里每个模型的 remainingFraction ————————
  let models = []; // [{ label, fraction, resetTime }]
  let detectedLabel = null;
  let lastFraction = null;
  let lastLabelForFraction = null;
  function currentQuota() {
    if (!models.length) return null;
    let m = null;
    if (prefs.quotaModel && prefs.quotaModel !== 'auto') m = models.find((x) => x.label === prefs.quotaModel);
    if (!m && detectedLabel) m = models.find((x) => x.label === detectedLabel);
    if (!m) m = models.slice().sort((a, b) => a.fraction - b.fraction)[0];
    return m;
  }
  function applyQuota() {
    const m = currentQuota();
    if (!m) return;
    const pct = Math.max(0, Math.min(100, m.fraction * 100));
    const thr = Number(runtime.settings.lowThreshold);
    const threshold = Number.isFinite(thr) && thr >= 0 ? thr : 10;
    const prevLow = !!runtime.lastLow;
    const low = prevLow ? pct < threshold * 1.2 : pct < threshold;
    runtime.lastLow = low;
    // 额度刷新：同一模型的剩余比例明显回升
    if (lastFraction !== null && lastLabelForFraction === m.label && m.fraction - lastFraction >= 0.2) {
      runtime.topUpSeq++;
      runtime.topUpAt = Date.now();
    }
    lastFraction = m.fraction;
    lastLabelForFraction = m.label;
    runtime.balance = {
      ok: true, stale: false, low, total: Number(pct.toFixed(1)), recharge: 0, bonus: 0,
      currency: '%', label: m.label, resetTime: m.resetTime || null, fetchedAt: Date.now(),
    };
    bump();
  }
  async function pollQuota() {
    const addr = env.ANTIGRAVITY_LS_ADDRESS;
    const token = env.ANTIGRAVITY_CSRF_TOKEN;
    if (!addr) return;
    try {
      const resp = await loopbackFetch(`http://${addr}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          ...(token ? { 'x-codeium-csrf-token': token, 'x-antigravity-csrf-token': token } : {}),
        },
        body: '{}',
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const cfgs = data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
      models = cfgs
        .filter((c) => c?.label && c.quotaInfo)
        .map((c) => ({
          label: String(c.label),
          fraction: Number(c.quotaInfo.remainingFraction ?? 1),
          resetTime: c.quotaInfo.resetTime || null,
        }));
      applyQuota();
    } catch {
      if (runtime.balance) { runtime.balance = { ...runtime.balance, stale: true }; bump(); }
    }
  }
  const quotaTimer = setInterval(() => void pollQuota(), 30000);
  quotaTimer.unref();

  // ———————— 事件源：轮询 Antigravity 会话运行状态 ————————
  let lastRunState = 'RUN_STATE_IDLE';
  let lastConvStates = new Map();
  async function pollConversations() {
    const addr = env.ANTIGRAVITY_LS_ADDRESS;
    const token = env.ANTIGRAVITY_CSRF_TOKEN;
    if (!addr) return;
    try {
      const resp = await loopbackFetch(`http://${addr}/product.v1.ConversationService/ListConversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          ...(token ? { 'x-antigravity-csrf-token': token } : {}),
        },
        body: JSON.stringify({ pageSize: 30 }),
        signal: AbortSignal.timeout(3000),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      const convs = Array.isArray(data.conversations) ? data.conversations : [];
      let aggregate = 'RUN_STATE_IDLE';
      for (const c of convs) {
        const rs = c?.state?.runState || 'RUN_STATE_IDLE';
        if (rs === 'RUN_STATE_RUNNING') aggregate = 'RUN_STATE_RUNNING';
        else if (rs === 'RUN_STATE_CANCELLING' && aggregate !== 'RUN_STATE_RUNNING') aggregate = 'RUN_STATE_CANCELLING';
      }
      const wasRunning = lastRunState !== 'RUN_STATE_IDLE';
      const nowRunning = aggregate !== 'RUN_STATE_IDLE';
      if (!wasRunning && nowRunning) {
        runtime.agentRunning = true;
        setWork('thinking');
      } else if (wasRunning && !nowRunning) {
        runtime.agentRunning = false;
        setWork('idle');
        runtime.turnEndSeq++;
        runtime.turnEnd = {
          seq: runtime.turnEndSeq,
          kind: lastRunState === 'RUN_STATE_CANCELLING' ? 'interrupted' : 'completed',
          turn: null,
          at: Date.now(),
        };
        bump();
      } else if (wasRunning && nowRunning && lastRunState !== aggregate) {
        bump();
      }
      lastRunState = aggregate;
      lastConvStates = new Map(convs.map((c) => [c.id, c?.state?.runState]));
    } catch {
      /* 网络抖动不影响桌宠 */
    }
  }
  const convTimer = setInterval(() => void pollConversations(), 1000);
  convTimer.unref();


  // ———————— HTTP 服务（loopback，供注入页面访问）————————
  function cors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'range, content-type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  function send(res, status, type, body) {
    cors(res);
    res.statusCode = status;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(body);
  }
  const json = (res, obj, status = 200) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));
  function readBody(req, limit = 8192) {
    return new Promise((ok, bad) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) { bad(new Error('too large')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
      req.on('error', bad);
    });
  }

  function statePayload() {
    return {
      seq: runtime.seq,
      schemaVersion: SCHEMA_VERSION,
      ts: Date.now(),
      period: null,
      periodSeq: 0,
      work: { mode: runtime.workMode, since: runtime.workSince },
      tools: { ...runtime.tools },
      errors: { ...runtime.errors },
      pendingApprovals: [...runtime.pendingApprovals.values()],
      turnEnd: { seq: runtime.turnEndSeq, ...(runtime.turnEnd || {}) },
      topUpSeq: runtime.topUpSeq,
      topUpAt: runtime.topUpAt,
      agentRunning: runtime.agentRunning,
      balance: runtime.balance,
      spend: {
        day: runtime.spend.day,
        today: Number(runtime.spend.today.toFixed(6)),
        tokensToday: runtime.spend.tokensToday,
        turn: runtime.spend.turn,
        turnAmount: Number(runtime.spend.turnAmount.toFixed(6)),
        turnTokens: runtime.spend.turnTokens,
        lastTurn: runtime.spend.lastTurn,
        sources: [],
      },
      config: { lowThreshold: Number(runtime.settings.lowThreshold) || 10 },
    };
  }

  let cdpStatusFn = () => ({ state: 'starting', targets: 0 });
  let injector = null;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const method = String(req.method || 'GET').toUpperCase();
      if (method === 'OPTIONS') { cors(res); res.statusCode = 204; res.end(); return; }
      const p = url.pathname;

      if (p === URL_PREFIX + '/ping') {
        return json(res, { ok: true, plugin: PLUGIN_NAME, uptimeMs: Date.now() - bootedAt, ts: new Date().toISOString() });
      }
      if (p === URL_PREFIX + '/state') return json(res, statePayload());
      if (p === URL_PREFIX + '/agy-status') {
        return json(res, {
          enabled, cdp: cdpStatusFn(), agentRunning: runtime.agentRunning, runState: lastRunState,
          models, quotaModel: prefs.quotaModel, detected: detectedLabel, quota: runtime.balance,
          lowThreshold: runtime.settings.lowThreshold,
        });
      }
      if (p === URL_PREFIX + '/agy-model' && method === 'POST') {
        let body = {};
        try { body = JSON.parse(await readBody(req)); } catch {}
        prefs.quotaModel = String(body.model || 'auto');
        await savePrefs();
        applyQuota();
        return json(res, { ok: true, quotaModel: prefs.quotaModel });
      }
      if (p === URL_PREFIX + '/agy-enabled' && method === 'POST') {
        let body = {};
        try { body = JSON.parse(await readBody(req)); } catch {}
        enabled = body.enabled !== false;
        injector?.pushNow();
        return json(res, { ok: true, enabled });
      }
      if (p === URL_PREFIX + '/config') {
        if (method === 'GET') {
          return json(res, { ok: true, version: SCHEMA_VERSION, settings: runtime.settings, spend: runtime.spend });
        }
        if (method !== 'PUT' && method !== 'POST') return send(res, 405, 'text/plain', 'method not allowed');
        let patch = null;
        try { patch = JSON.parse(await readBody(req)); } catch { patch = null; }
        if (!patch || typeof patch !== 'object') return send(res, 400, 'text/plain', 'bad json');
        const s = patch.settings && typeof patch.settings === 'object' ? patch.settings : patch;
        Object.assign(runtime.settings, normalizeSettings(s, runtime.settings));
        bump();
        try { await store.writeConfigNow(); } catch {}
        return json(res, { ok: true, version: SCHEMA_VERSION, settings: runtime.settings });
      }
      if (p === HARDWARE_PATH) {
        let sample;
        try { sample = await hardware.sample(); } catch (err) {
          sample = { ok: true, at: Date.now(), cpu: null, mem: null, gpus: [], gpuError: String(err?.message || err) };
        }
        return json(res, sample);
      }
      if (p.startsWith(URL_PREFIX + '/assets/')) {
        const rel = decodeURIComponent(p.slice((URL_PREFIX + '/assets/').length));
        const file = path.resolve(ASSET_ROOT, rel);
        if (file !== ASSET_ROOT && !file.startsWith(ASSET_ROOT + path.sep)) return send(res, 403, 'text/plain', 'forbidden');
        let bytes;
        try { bytes = await fs.readFile(file); } catch { return send(res, 404, 'text/plain', 'not found'); }
        return send(res, 200, CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', bytes);
      }
      send(res, 404, 'text/plain', 'not found');
    } catch (err) {
      console.warn('[closure-pet] route error:', err?.message || err);
      try { send(res, 500, 'text/plain', 'internal error'); } catch {}
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log('[agy-closure-pet] serving at', base);

  injector = startStageInjector({
    getBaseUrl: () => base,
    isEnabled: () => enabled,
    getModelLabels: () => (prefs.quotaModel === 'auto' ? models.map((m) => m.label) : []),
    onModel: (label) => {
      if (label !== detectedLabel) { detectedLabel = label; applyQuota(); }
    },
    env,
  });
  void pollQuota();
  cdpStatusFn = () => injector.status();
  void injector.tick();
  void pollConversations();

  let sidecarApp = null;
  if (env.ANTIGRAVITY_SIDECAR_WEB_PORT && env.ANTIGRAVITY_SIDECAR_UI_TOKEN?.trim()) {
    const { SidecarApp } = await loadSdk();
    const app = new SidecarApp();
    const page = () => statusPage({ base });
    app.page('/', page);
    app.page('/ui.html', page);
    await app.run();
    sidecarApp = app;
  }

  let shuttingDown = false;
  async function shutdown(reason) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('[agy-closure-pet] stopping:', reason);
    clearInterval(convTimer);
    clearInterval(quotaTimer);
    stopReload();
    stopWatchdog();
    try { await store.writeConfigNow(); } catch {}
    try { await injector.stop(); } catch {}
    try { server.close(); } catch {}
    try { await sidecarApp?.close?.(); } catch {}
    process.exit(0);
  }
  const stopReload = startSelfReloadWatcher(HERE, () => void shutdown('files updated'));
  const stopWatchdog = startHostWatchdog(env.ANTIGRAVITY_LS_ADDRESS, shutdown);
  for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => void shutdown(sig));

  return { store, injector, server, base, shutdown };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain && (process.env.ANTIGRAVITY_LS_ADDRESS || process.env.ANTIGRAVITY_SIDECAR_WEB_PORT)) {
  await startClosurePetSidecar();
}
