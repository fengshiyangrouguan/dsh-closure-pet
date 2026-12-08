import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loopbackFetch } from './host_utils.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT_FILE =
  process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')
    : process.platform === 'win32'
      ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort')
      : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort');

function resolveProductRoots(env = process.env) {
  const dataDir = env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if (dataDir) {
    const root = resolve(dataDir);
    for (let dir = root; dir !== dirname(dir); dir = dirname(dir)) {
      if (dir.endsWith('sidecar_data')) return [dirname(dir)];
    }
    return [root];
  }
  return ['antigravity', 'antigravity-ide'].map((p) => join(homedir(), '.gemini', p));
}

function createWindowOriginResolver(env = process.env) {
  const roots = resolveProductRoots(env);
  let cachedOrigin = null;
  return () => {
    if (cachedOrigin) return cachedOrigin;
    const address = env.ANTIGRAVITY_LS_ADDRESS || '';
    const m = /^(127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(address);
    if (!m) return null;
    for (const root of roots) {
      try {
        const hub = JSON.parse(readFileSync(join(root, 'daemon', `hub_${m[2]}.json`), 'utf8'));
        if (hub?.httpPort === Number(m[2]) && Number.isInteger(hub.httpsPort) && hub.httpsPort > 0) {
          cachedOrigin = new URL(`https://127.0.0.1:${hub.httpsPort}`).origin;
          return cachedOrigin;
        }
      } catch {}
    }
    return null;
  };
}


function detectModel(labels) {
  const norm = (s) => s.replace(/[()]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const trig = document.querySelector("[data-testid=model-selector-trigger]");
  if (!trig) return null;
  const t = norm(trig.textContent || "");
  let best = null;
  for (const l of labels) {
    if (t.includes(norm(l)) && (!best || l.length > best.length)) best = l;
  }
  return best;
}

export function buildClientBundle(owner, baseUrl) {
  const clientPath = resolve(HERE, '..', '..', 'client', 'client.js');
  const clientCode = readFileSync(clientPath, 'utf8');
  const hash = createHash('sha256').update(clientCode + baseUrl).digest('hex').slice(0, 16);
  const code = `(() => {
    const prev = globalThis.__agyClosureInjector;
    if (prev && prev.hash === ${JSON.stringify(hash)} && prev.owner === ${Number(owner)}) return 'same';
    try { prev && prev.dispose && prev.dispose(); } catch {}
    globalThis.__AGY_CLOSURE_BASE__ = ${JSON.stringify(baseUrl)};
    ${clientCode}
    globalThis.__agyClosureInjector = {
      owner: ${Number(owner)}, hash: ${JSON.stringify(hash)},
      dispose() {
        try { globalThis.__dshClosurePet && globalThis.__dshClosurePet.dispose && globalThis.__dshClosurePet.dispose(); } catch {}
        try { document.getElementById('agy-closure-pet-mount')?.remove(); } catch {}
        try { delete globalThis.__dshClosurePet; } catch {}
        globalThis.__agyClosureInjector = undefined;
      },
    };
    return 'installed';
  })()`;
  return { code, hash };
}

export function startStageInjector({ getBaseUrl, isEnabled = () => true, getModelLabels = () => [], onModel = () => {}, env = process.env }) {
  const owner = Date.now();
  let bundle = null;
  let bundleBase = '';
  const getExpectedOrigin = createWindowOriginResolver(env);
  const sockets = new Map();
  let engineBundleCache = null;
  let stopped = false;
  let busy = false;
  let pendingPush = false;
  let cdpStatus = 'starting';
  let lastPages = [];
  let lastPagesAt = 0;

  function retire(entry, id) {
    if (entry.closed) return;
    entry.closed = true;
    for (const cb of entry.pending.values()) cb(undefined);
    entry.pending.clear();
    try { entry.ws.close(); } catch {}
    if (sockets.get(id) === entry) sockets.delete(id);
  }

  function sendCommand(entry, method, params, timeoutMs = 4000) {
    return new Promise((resolveCmd) => {
      if (entry.ws.readyState !== 1) return resolveCmd(undefined);
      const id = entry.nextId++;
      const timer = setTimeout(() => {
        entry.pending.delete(id);
        resolveCmd(undefined);
      }, timeoutMs);
      entry.pending.set(id, (msg) => {
        clearTimeout(timer);
        resolveCmd(msg?.result);
      });
      try {
        entry.ws.send(JSON.stringify({ id, method, params }));
      } catch {
        clearTimeout(timer);
        entry.pending.delete(id);
        resolveCmd(undefined);
      }
    });
  }

  async function evaluate(entry, expression, timeoutMs = 4000) {
    if (!entry.context) return undefined;
    const res = await sendCommand(entry, 'Runtime.evaluate', {
      uniqueContextId: entry.context,
      expression,
      returnByValue: true,
    }, timeoutMs);
    return res?.result?.value;
  }

  async function connectTarget(target) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const entry = {
      ws,
      pending: new Map(),
      nextId: 1,
      closed: false,
      frameId: null,
      context: null,
      origin: new URL(target.url).origin,
    };
    await new Promise((res, rej) => {
      const timer = setTimeout(() => { retire(entry, target.id); rej(new Error('ws timeout')); }, 3000);
      ws.onopen = () => { clearTimeout(timer); res(); };
      ws.onerror = () => { clearTimeout(timer); retire(entry, target.id); rej(new Error('ws error')); };
    });
    if (stopped) { retire(entry, target.id); throw new Error('stopped'); }

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.method === 'Runtime.executionContextCreated') {
          const ctx = msg.params?.context;
          if (ctx?.auxData?.isDefault && ctx.auxData.frameId === entry.frameId) {
            entry.context = ctx.origin === entry.origin ? ctx.uniqueId : null;
          }
        } else if (
          msg.method === 'Runtime.executionContextsCleared' ||
          (msg.method === 'Runtime.executionContextDestroyed' && msg.params?.executionContextUniqueId === entry.context)
        ) {
          entry.context = null;
        }
        const cb = entry.pending.get(msg.id);
        if (cb) {
          entry.pending.delete(msg.id);
          cb(msg);
        }
      } catch {}
    };
    ws.onerror = ws.onclose = () => retire(entry, target.id);
    sockets.set(target.id, entry);

    const tree = await sendCommand(entry, 'Page.getFrameTree', {});
    entry.frameId = tree?.frameTree?.frame?.id || null;
    if (!entry.frameId || !(await sendCommand(entry, 'Runtime.enable', {}))) {
      retire(entry, target.id);
      throw new Error('frame init failed');
    }
    return entry;
  }

  async function discoverPages() {
    const now = Date.now();
    if (lastPages.length > 0 && now - lastPagesAt < 4000) return lastPages;

    let portStr = '';
    try {
      portStr = readFileSync(PORT_FILE, 'utf8').split(/\r?\n/)[0].trim();
    } catch {
      cdpStatus = 'missing_port';
      return [];
    }
    const port = Number(portStr);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      cdpStatus = 'missing_port';
      return [];
    }

    try {
      const resp = await loopbackFetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(2500),
        redirect: 'error',
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const targets = await resp.json();
      const expectedOrigin = getExpectedOrigin();
      const wsOrigin = `ws://127.0.0.1:${port}`;

      const filtered = targets.filter((t) => {
        if (t?.type !== 'page' || typeof t.id !== 'string' || !t.url || !t.webSocketDebuggerUrl) return false;
        if (!URL.canParse(t.url) || !URL.canParse(t.webSocketDebuggerUrl)) return false;
        const u = new URL(t.url);
        const ws = new URL(t.webSocketDebuggerUrl);
        if (ws.origin !== wsOrigin || ws.pathname !== `/devtools/page/${t.id}`) return false;
        if (expectedOrigin) return u.origin === expectedOrigin;
        return u.hostname === '127.0.0.1' || u.hostname === 'localhost';
      });

      const keepIds = new Set(filtered.map((t) => t.id));
      for (const [id, ent] of sockets.entries()) {
        if (!keepIds.has(id)) retire(ent, id);
      }
      lastPages = filtered;
      if (filtered.length > 0) lastPagesAt = now;
      cdpStatus = filtered.length > 0 ? 'connected' : 'waiting_window';
      return filtered;
    } catch {
      cdpStatus = 'unreachable';
      return [];
    }
  }

  async function tick() {
    if (stopped) return;
    if (busy) {
      pendingPush = true;
      return;
    }
    busy = true;
    try {
      const pages = await discoverPages();
      let connectedCount = 0;

      for (const target of pages) {
        if (stopped) break;
        try {
          const entry = sockets.get(target.id) || (await connectTarget(target));
          if (!entry.context) continue;

          // Verify this is an Antigravity workbench shell window (not a browser subagent tab)
          const isShell = await evaluate(entry, `Boolean(document.querySelector('.agy-shell, [data-testid="agent-input-box"], [data-testid="conversation-view"]'))`);
          if (!isShell) continue;

          const wantOn = Boolean(isEnabled());
          const cur = await evaluate(entry, 'globalThis.__agyClosureInjector ? { owner: globalThis.__agyClosureInjector.owner, hash: globalThis.__agyClosureInjector.hash } : null');
          if (!wantOn) {
            if (cur) await evaluate(entry, 'globalThis.__agyClosureInjector.dispose()');
            connectedCount++;
            continue;
          }
          const base = getBaseUrl();
          if (!bundle || bundleBase !== base) { bundle = buildClientBundle(owner, base); bundleBase = base; }
          if (!cur || cur.owner !== owner || cur.hash !== bundle.hash) {
            await evaluate(entry, bundle.code, 15000);
          }
          const labels = getModelLabels();
          if (labels.length) {
            const found = await evaluate(entry, "(" + detectModel.toString() + ")(" + JSON.stringify(labels) + ")");
            onModel(found || null);
          }
          connectedCount++;
        } catch {
          /* target closed mid-tick */
        }
      }

      if (pages.length > 0) {
        cdpStatus = connectedCount > 0 ? 'connected' : 'waiting_window';
      }
    } finally {
      busy = false;
      if (pendingPush && !stopped) {
        pendingPush = false;
        void tick();
      }
    }
  }

  const timer = setInterval(() => void tick(), 2500);
  timer.unref();

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets.entries()].map(async ([id, entry]) => {
      try {
        await evaluate(entry, `globalThis.__agyClosureInjector?.owner === ${owner} && globalThis.__agyClosureInjector.dispose()`);
      } finally {
        retire(entry, id);
      }
    }));
  }

  return {
    tick,
    pushNow: () => void tick(),
    stop,
    status: () => ({ state: cdpStatus, portFile: PORT_FILE, targets: sockets.size }),
  };
}

