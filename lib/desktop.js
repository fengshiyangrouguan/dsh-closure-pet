// dsh-closure-pet 系统级桌面副窗的宿主侧进程管理（参照 dsh-copy-toast）。
// 副窗是独立 Electron 置顶窗，detached 运行、可脱离 DSH 存活；是否显示由总开关
// enabled（以及同步镜像 desktopWindow）统一控制，这里只管进程的 start/stop/status。
// 本机没有 Electron 时，自动从 npmmirror 下载一份到插件独立目录，不依赖 DSH 桌面版自带。
import { createConnection } from 'node:net'
import { readdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, unlinkSync, statSync, mkdirSync, openSync, closeSync, rmSync, createWriteStream } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { Readable, Transform } from 'node:stream'

async function findXDisplay() {
  const dir = '/tmp/.X11-unix'
  const names = await readdir(dir).catch(() => [])
  for (const name of names.filter(n => /^X\d+$/.test(n)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))) {
    const path = join(dir, name)
    try { if (!statSync(path).isSocket()) continue } catch { continue }
    const live = await new Promise(resolve => {
      const socket = createConnection(path)
      function finish(ok) { socket.destroy(); resolve(ok) }
      socket.setTimeout(200, () => finish(false))
      socket.once('error', () => finish(false))
      socket.once('connect', () => finish(true))
    })
    if (live) return ':' + name.slice(1)
  }
  return null
}

export async function desktopLaunch({ platform = process.platform, getuid = process.getuid,
  env = process.env, findDisplay = findXDisplay, warn = console.warn } = {}) {
  const launch = { env: { ...env }, args: [] }
  if (platform !== 'linux') return launch
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) {
    const display = await findDisplay()
    if (!display) return { error: 'Linux 未检测到 DISPLAY、WAYLAND_DISPLAY 或可连接的 X11 socket，跳过桌面副窗启动。' }
    launch.env.DISPLAY = display
    warn('[closure-pet] 检测到 X11 socket，副窗回退使用 DISPLAY=' + display)
  }
  if (typeof getuid === 'function' && getuid() === 0) {
    launch.args.push('--no-sandbox')
    warn('[closure-pet] Linux root 回退：副窗使用 --no-sandbox，已禁用 Chromium 沙箱，建议改用普通用户。')
  }
  return launch
}

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = join(HERE, '..')
const HELPER_MAIN = join(PKG_ROOT, 'runtime', 'electron-helper', 'main.cjs')
const MIN_ELECTRON_BYTES = 5 * 1024 * 1024
const ELECTRON_VERSION = process.env.DSH_CLOSURE_ELECTRON_VERSION || '43.3.0'
const ELECTRON_MIRROR = (process.env.DSH_CLOSURE_ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/').replace(/\/+$/, '') + '/'
const NO_DOWNLOAD = process.env.DSH_CLOSURE_DESKTOP_NO_DOWNLOAD === '1'
const PROVISION_COOLDOWN_MS = 60 * 1000

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

export function createDesktopManager(opts) {
  const dshHome = (opts && opts.dshHome) || process.env.DSH_HOME || process.env.HOME || process.env.USERPROFILE || ''
  const STATE_DIR = join(dshHome, 'closure-pet-desktop')
  const STATE_FILE = join(STATE_DIR, 'helper.json')
  const PET_ELECTRON_DIR = join(dshHome, 'electron')
  const OWN_ELECTRON_DIR = join(STATE_DIR, 'electron')
  const LOG_FILE = join(STATE_DIR, 'helper.log')
  let child = null
  let lastSpawnAt = 0
  let lastError = ''
  let provisionTask = null
  let provisionAttemptAt = 0
  const provision = {
    state: 'idle',
    percent: 0,
    received: 0,
    total: 0,
    error: '',
    version: ELECTRON_VERSION,
    dir: OWN_ELECTRON_DIR,
    startedAt: 0,
    finishedAt: 0,
  }

  function electronRel() {
    if (process.platform === 'win32') return join('electron.exe')
    if (process.platform === 'darwin') return join('Electron.app', 'Contents', 'MacOS', 'Electron')
    return join('electron')
  }
  function isRealElectron(file) {
    try { const st = statSync(file); return st.isFile() && st.size >= MIN_ELECTRON_BYTES } catch { return false }
  }
  function electronPath() {
    const explicit = process.env.DSH_CLOSURE_DESKTOP_ELECTRON
    if (explicit && isRealElectron(explicit)) return explicit
    const rel = electronRel()
    const shared = join(PET_ELECTRON_DIR, rel)
    if (isRealElectron(shared)) return shared
    const own = join(OWN_ELECTRON_DIR, rel)
    if (isRealElectron(own)) return own
    return ''
  }

  function electronZipUrl() {
    const platform = process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux'
    const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'ia32' : 'x64'
    return ELECTRON_MIRROR + 'v' + ELECTRON_VERSION + '/electron-v' + ELECTRON_VERSION + '-' + platform + '-' + arch + '.zip'
  }

  async function downloadZip(url, dest) {
    const response = await fetch(url, { redirect: 'follow' })
    if (!response.ok || !response.body) throw new Error('下载 Electron 失败 HTTP ' + response.status)
    const total = Number(response.headers.get('content-length') || 0)
    provision.total = Number.isFinite(total) && total > 0 ? total : 0
    provision.received = 0
    provision.percent = 0
    const meter = new Transform({
      transform(chunk, _enc, done) {
        provision.received += chunk.length
        if (provision.total > 0) provision.percent = Math.min(99, Math.floor((provision.received / provision.total) * 100))
        done(null, chunk)
      },
    })
    try {
      await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(dest))
    } catch (e) {
      rmSync(dest, { force: true })
      throw e
    }
    if (provision.total > 0 && provision.received < provision.total) {
      rmSync(dest, { force: true })
      throw new Error('Electron 下载不完整：' + provision.received + '/' + provision.total + ' 字节')
    }
    return provision.received
  }

  async function extractZip(zip, dir) {
    if (process.platform === 'win32') {
      await new Promise((resolve, reject) => {
        const proc = spawn('tar.exe', ['-xf', zip, '-C', dir], { stdio: 'ignore', windowsHide: true })
        proc.on('error', reject)
        proc.on('exit', (code) => { if (code === 0) { resolve() } else { reject(new Error('tar.exe 解压失败 exit ' + code)) } })
      })
      return
    }
    try {
      await new Promise((resolve, reject) => {
        const proc = spawn('unzip', ['-o', '-q', zip, '-d', dir], { stdio: 'ignore' })
        proc.on('error', reject)
        proc.on('exit', (code) => { if (code === 0) { resolve() } else { reject(new Error('unzip 失败 exit ' + code)) } })
      })
    } catch {
      const { default: extract } = await import('@electron-internal/extract-zip')
      await extract(zip, { dir })
    }
  }

  function provisionElectron() {
    if (provisionTask) return provisionTask
    if (NO_DOWNLOAD) {
      provision.state = 'failed'
      provision.error = '已禁用 Electron 自动下载（DSH_CLOSURE_DESKTOP_NO_DOWNLOAD=1），且本机未找到 Electron'
      return Promise.resolve('')
    }
    const existing = electronPath()
    if (existing) return Promise.resolve(existing)
    if (provision.state === 'failed' && Date.now() - provisionAttemptAt < PROVISION_COOLDOWN_MS) {
      return Promise.resolve('')
    }
    provisionAttemptAt = Date.now()
    provision.state = 'running'
    provision.percent = 0
    provision.received = 0
    provision.total = 0
    provision.error = ''
    provision.startedAt = Date.now()
    provision.finishedAt = 0
    const url = electronZipUrl()
    let zip = ''
    const task = (async () => {
      try {
        mkdirSync(OWN_ELECTRON_DIR, { recursive: true })
        zip = join(OWN_ELECTRON_DIR, 'electron-v' + ELECTRON_VERSION + '.zip')
        await downloadZip(url, zip)
        provision.state = 'extracting'
        await extractZip(zip, OWN_ELECTRON_DIR)
        rmSync(zip, { force: true })
        const exe = join(OWN_ELECTRON_DIR, electronRel())
        if (!isRealElectron(exe)) throw new Error('解压后没有可用的 Electron：' + exe)
        provision.state = 'done'
        provision.percent = 100
        provision.finishedAt = Date.now()
        lastError = ''
        return exe
      } catch (error) {
        provision.state = 'failed'
        provision.error = (error && error.message) ? error.message : String(error)
        provision.finishedAt = Date.now()
        try { if (zip) rmSync(zip, { force: true }) } catch {}
        return ''
      }
    })().finally(() => { if (provisionTask === task) provisionTask = null })
    provisionTask = task
    return task
  }

  function readState() {
    try {
      const raw = readFileSync(STATE_FILE, 'utf8').trim()
      if (!raw) return null
      const s = JSON.parse(raw)
      if (!s || typeof s.port !== 'number' || s.port <= 0) return null
      return s
    } catch { return null }
  }
  function clearState() { try { unlinkSync(STATE_FILE) } catch {} }
  function pidAlive(pid) {
    if (!pid) return false
    try { process.kill(pid, 0); return true } catch { return false }
  }
  function helperAlive() {
    const s = readState()
    if (!s) return false
    if (child && child.pid === s.pid && child.exitCode !== null) return false
    return pidAlive(s.pid)
  }
  async function waitForState(ms) {
    const deadline = Date.now() + ms
    while (Date.now() < deadline) { const s = readState(); if (s) return s; await sleep(120) }
    return null
  }

  async function startInner() {
    if (helperAlive()) { lastError = ''; return { ok: true, already: true, state: readState() } }
    if (!existsSync(HELPER_MAIN)) { lastError = '缺少副窗脚本 ' + HELPER_MAIN; return { ok: false, error: lastError } }
    const launch = await desktopLaunch()
    if (launch.error) {
      if (lastError !== launch.error) console.warn('[closure-pet] ' + launch.error)
      lastError = launch.error
      return { ok: false, error: lastError }
    }
    lastError = ''
    let exe = electronPath()
    if (!exe) {
      exe = await provisionElectron()
    }
    if (!exe) {
      lastError = provision.error || ('未找到 Electron 运行时（期望在 ' + PET_ELECTRON_DIR + '，自动下载也未成功）')
      return { ok: false, error: lastError, provision: { state: provision.state, percent: provision.percent, error: provision.error } }
    }
    if (Date.now() - lastSpawnAt < 1500) return { ok: true, starting: true }
    try { mkdirSync(STATE_DIR, { recursive: true }) } catch {}
    clearState()
    lastSpawnAt = Date.now()
    const env = Object.assign(launch.env, { DSH_HOME: dshHome, DSH_CLOSURE_DESKTOP_LOG: LOG_FILE })
    for (const ek of Object.keys(env)) { if (ek.toUpperCase() === 'ELECTRON_RUN_AS_NODE') delete env[ek] }
    let outFd = -1, errFd = -1
    try { outFd = openSync(join(STATE_DIR, 'spawn-stdout.log'), 'a'); errFd = openSync(join(STATE_DIR, 'spawn-stderr.log'), 'a') } catch {}
    try {
      const stdio = (outFd >= 0 && errFd >= 0) ? ['ignore', outFd, errFd] : 'ignore'
      child = spawn(exe, [...launch.args, HELPER_MAIN], { stdio, detached: true, windowsHide: true, env, cwd: dirname(HELPER_MAIN) })
      child.unref()
      if (outFd >= 0) { try { closeSync(outFd) } catch {} }
      if (errFd >= 0) { try { closeSync(errFd) } catch {} }
      child.on('error', (e) => { lastError = '副窗进程错误：' + (e && e.message); child = null })
      child.on('exit', (code) => { if (child && child.exitCode !== null) child = null; if (code && code !== 0) lastError = '副窗退出码 ' + code + '，详见 ' + join(STATE_DIR, 'spawn-stderr.log') })
    } catch (e) {
      lastError = '启动副窗失败：' + (e && e.message)
      child = null
      return { ok: false, error: lastError }
    }
    const s = await waitForState(6000)
    if (s) { lastError = ''; return { ok: true, state: s, electron: exe } }
    lastError = lastError || '副窗未在 6 秒内就绪，见 ' + LOG_FILE
    return { ok: false, error: lastError, electron: exe }
  }

  async function stop() {
    const s = readState()
    const pid = s && s.pid
    if (s && s.port) {
      try { await fetch('http://127.0.0.1:' + s.port + '/desktop/quit', { method: 'POST', signal: AbortSignal.timeout(1200) }) } catch {}
      await sleep(400)
    }
    if (pid && pidAlive(pid)) { try { process.kill(pid) } catch {} }
    clearState()
    child = null
    lastError = ''
    return { ok: true }
  }

  function status() {
    const s = readState()
    return {
      running: helperAlive(),
      pid: s ? s.pid : null,
      port: s ? s.port : null,
      startedAt: s ? s.startedAt : null,
      electron: electronPath() || null,
      helper: HELPER_MAIN,
      stateFile: STATE_FILE,
      logFile: LOG_FILE,
      lastError: lastError || null,
      provision: { state: provision.state, percent: provision.percent, received: provision.received, total: provision.total, error: provision.error, version: provision.version, dir: provision.dir },
    }
  }

  let startTask = null
  function start() {
    if (startTask) return startTask
    startTask = startInner().finally(() => { startTask = null })
    return startTask
  }

  return { start, stop, status, electronPath, helperAlive, readState, provisionElectron }
}
