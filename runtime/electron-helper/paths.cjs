'use strict'
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')

const PKG_ROOT = path.resolve(__dirname, '..', '..')
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const STATE_DIR = path.join(DSH_HOME, 'closure-pet-desktop')
const STATE_FILE = path.join(STATE_DIR, 'helper.json')
const CONFIG_FILE = path.join(DSH_HOME, '.dshcl.json')
const PREFIX = '/dsh-closure'
const BASE_PORT = Number(process.env.DSH_CLOSURE_DESKTOP_PORT) || 52790
const TOP_INTERVAL_MS = 3000
const LOG_FILE = process.env.DSH_CLOSURE_DESKTOP_LOG || ''

const MIME = {
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.gif': 'image/gif',
  '.webm': 'video/webm', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.atlas': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
}

try { fs.mkdirSync(STATE_DIR, { recursive: true }) } catch (e) {}

function log(msg) {
  if (!LOG_FILE) return
  try { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.appendFileSync(LOG_FILE, '[' + new Date().toISOString() + '] ' + msg + '\n') } catch (e) {}
}

function readConfigFile() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) } catch (e) { return { version: 1, settings: {}, spend: {} } }
}

function writeConfigFile(cfg) {
  try {
    fs.mkdirSync(DSH_HOME, { recursive: true })
    const tmp = CONFIG_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8')
    fs.renameSync(tmp, CONFIG_FILE)
    return true
  } catch (e) { log('config write failed: ' + e.message); return false }
}

// 复用已有的 /state 轮询，只在配置文件变化时重新读取日程。
let scheduleMtime = -1
let schedule = {}
function idleState() {
  try {
    const mtime = fs.statSync(CONFIG_FILE).mtimeMs
    if (mtime !== scheduleMtime) {
      const settings = readConfigFile().settings || {}
      schedule = { workSchedule: settings.workSchedule, offwork: settings.offwork }
      scheduleMtime = mtime
    }
  } catch { /* 首次启动可能尚无配置文件 */ }
  return {
    seq: 0, schemaVersion: 1, ts: 0, period: 'offline', periodSeq: 0,
    work: { mode: 'idle', since: Date.now() }, tools: { ok: 0, fail: 0 }, errors: { count: 0 },
    pendingApprovals: [], turnEnd: { seq: 0 }, topUpSeq: 0, agentRunning: false,
    balance: { ok: false, stale: true, reason: 'desktop-idle', currency: 'CNY' },
    spend: { day: '', today: 0, tokensToday: 0, turnAmount: 0, sources: [] },
    config: { lowThreshold: 10, ...schedule },
  }
}

module.exports = { PKG_ROOT, DSH_HOME, STATE_DIR, STATE_FILE, CONFIG_FILE, PREFIX, BASE_PORT, TOP_INTERVAL_MS, LOG_FILE, MIME, log, readConfigFile, writeConfigFile, idleState }
