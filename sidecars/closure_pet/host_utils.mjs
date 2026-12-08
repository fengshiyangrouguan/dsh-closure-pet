import { request } from 'node:http';
import { execFile } from 'node:child_process';
import { watch } from 'node:fs';

const RESTRICTED_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95,
  101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161,
  179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563,
  587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060,
  5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

export function loopbackFetch(input, init = {}) {
  const url = new URL(input);
  if (!RESTRICTED_PORTS.has(Number(url.port))) return fetch(input, init);
  return new Promise((resolve, reject) => {
    const { signal } = init;
    const fail = (err) => reject(signal?.aborted ? signal.reason : new TypeError('fetch failed', { cause: err }));
    const req = request(url, { method: init.method || 'GET', headers: init.headers, signal }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && init.redirect === 'error') {
        res.destroy();
        return fail(new Error('unexpected redirect'));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('error', fail);
      res.on('end', () => resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(chunks), { status })));
    });
    req.on('error', fail);
    req.end(init.body);
  });
}

export function installAsyncSidecarRoutes(app, env = process.env) {
  const runAgent = (args, projectId) => new Promise((resolve, reject) => {
    const childEnv = { ...env };
    if (projectId) childEnv.ANTIGRAVITY_PROJECT_ID = projectId;
    const exe = env.ANTIGRAVITY_AGENTAPI_EXE;
    const file = exe || 'agentapi';
    const execArgs = exe ? ['agentapi', ...args] : args;
    execFile(file, execArgs, { encoding: 'utf8', env: childEnv, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) { reject(err); return; }
      try {
        const out = String(stdout ?? '').trim();
        resolve(out ? JSON.parse(out) : {});
      } catch (e) { reject(e); }
    });
  });

  app.api('/_sidecar/send-message', (data = {}) => {
    const args = ['send-message'];
    if (data.title) args.push('--title', data.title);
    args.push(data.conversationId, data.message);
    return runAgent(args, data.projectId);
  }, 'POST');
  app.api('/_sidecar/new-conversation', (data = {}) =>
    runAgent(['new-conversation', '--model', data.model || 'flash', data.message], data.projectId), 'POST');
  app.api('/_sidecar/get-conversation-metadata', (data = {}) =>
    runAgent(['get-conversation-metadata', data.conversationId]), 'POST');
}

export function installEpipeGuard(proc = process) {
  const isEpipe = (err) => err?.code === 'EPIPE';
  for (const s of [proc.stdout, proc.stderr]) {
    s?.on?.('error', (err) => { if (!isEpipe(err)) throw err; });
  }
  const onFatal = (err) => {
    if (isEpipe(err)) return;
    try { console.error('[agy-wallpaper-engine] fatal:', err); } catch {}
    proc.exit(1);
  };
  proc.on('uncaughtException', onFatal);
  proc.on('unhandledRejection', onFatal);
}

export function startSelfReloadWatcher(dir, onChange) {
  let timer = null;
  let watcher = null;
  try {
    watcher = watch(dir, { persistent: false }, (_ev, filename) => {
      if (!filename || filename.endsWith('.tmp')) return;
      if (!/\.(mjs|js|json)$/i.test(filename)) return;
      clearTimeout(timer);
      timer = setTimeout(() => onChange(), 400);
    });
  } catch {}
  return () => {
    clearTimeout(timer);
    try { watcher?.close(); } catch {}
  };
}

export function startHostWatchdog(lsAddress, onLost) {
  if (!lsAddress) return () => {};
  let misses = 0;
  const timer = setInterval(async () => {
    try {
      const r = await loopbackFetch(`http://${lsAddress}/healthz`, { signal: AbortSignal.timeout(2500) });
      await r.body?.cancel?.();
      misses = 0;
    } catch {
      if (++misses >= 4) {
        clearInterval(timer);
        onLost('language server exited');
      }
    }
  }, 5000);
  timer.unref();
  return () => clearInterval(timer);
}
