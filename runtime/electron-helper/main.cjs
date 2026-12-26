'use strict'
const { app, BrowserWindow, screen, ipcMain, dialog, Notification } = require('electron')
const fs = require('node:fs')
const C = require('./paths.cjs')
const { startServer } = require('./server.cjs')
C.log('boot main=' + __dirname + ' runAsNode=' + (process.env.ELECTRON_RUN_AS_NODE || '') + ' home=' + C.DSH_HOME + ' log=' + C.LOG_FILE)

process.on('uncaughtException', function (e) { C.log('uncaught: ' + (e && e.stack ? e.stack : String(e))) })

try {
  fs.mkdirSync(C.STATE_DIR, { recursive: true })
  app.setPath('userData', require('node:path').join(C.STATE_DIR, 'electron'))
} catch (e) { C.log('userData failed: ' + (e && e.message)) }

app.setName('dsh-closure-pet-desktop')
if (process.platform === 'win32') { try { app.setAppUserModelId('com.dsh.closurepet.desktop') } catch (e) {} }

let win = null
let server = null
let topTimer = null
let actualPort = 0

ipcMain.handle('pet-voice-directory', async event => {
  const trusted = () => win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === 'http://127.0.0.1:' + actualPort + '/'
  if (!trusted()) return null
  const result = await dialog.showOpenDialog(win, { title: '选择语音引擎安装父目录（模拟）', properties: ['openDirectory'] })
  if (result.canceled || result.filePaths.length !== 1 || !trusted()) return null
  try {
    const { issueDirectory } = await import('../../lib/voice/engine.js')
    return issueDirectory(C.DSH_HOME, result.filePaths[0])
  } catch { return null }
})

function clearState() { try { fs.unlinkSync(C.STATE_FILE) } catch (e) {} }
function writeState() {
  try {
    fs.mkdirSync(C.STATE_DIR, { recursive: true })
    fs.writeFileSync(C.STATE_FILE, JSON.stringify({ port: actualPort, pid: process.pid, startedAt: Date.now(), url: 'http://127.0.0.1:' + actualPort + '/' }) + '\n')
  } catch (e) { C.log('state write failed: ' + e.message) }
}

function keepOnTop() {
  if (!win || win.isDestroyed()) return
  try { if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver') } catch (e) {}
  try { if (!win.isVisible()) win.showInactive() } catch (e) {}
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch (e) {}
}

function createWindow(port) {
  const b = screen.getPrimaryDisplay().bounds
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, show: false,
    title: 'dsh-closure-pet-desktop',
    webPreferences: {
      preload: require('node:path').join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
      backgroundThrottling: false, devTools: false, spellcheck: false,
    },
  })
  try {
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.setIgnoreMouseEvents(true, { forward: true })
  } catch (e) { C.log('window flags: ' + e.message) }
  win.loadURL('http://127.0.0.1:' + port + '/')
  win.webContents.on('did-finish-load', function () {
    try { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); C.log('shown port=' + port) } catch (e) {}
  })
  win.webContents.on('console-message', function (_ev, level, message) { C.log('renderer[' + level + ']: ' + String(message).slice(0, 300)) })
  win.webContents.on('render-process-gone', function (_e, d) { C.log('renderer gone: ' + JSON.stringify(d)) })
  win.on('closed', function () { win = null })
  topTimer = setInterval(keepOnTop, C.TOP_INTERVAL_MS)
  if (topTimer.unref) topTimer.unref()
}

// 只接收本窗口的计时阶段和分钟数，通知文字由主进程生成。
ipcMain.on('pet-pomodoro', (event, phase, minutes) => {
  if (!win || win.isDestroyed() || event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== 'http://127.0.0.1:' + actualPort + '/') return
  if (!Notification.isSupported() || !['focus-complete', 'break-complete'].includes(phase)) return
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) return
  const rest = phase === 'focus-complete'
  try {
    new Notification({
      title: rest ? '番茄钟 · 专注完成' : '番茄钟 · 休息结束',
      body: rest ? '博士，休息 ' + minutes + ' 分钟吧！' : '博士，准备好下一轮了吗？',
      silent: true,
    }).show()
  } catch (e) { C.log('pomodoro notification: ' + e.message) }
})

ipcMain.on('pet-set-ignore', function (_e, v) {
  if (!win || win.isDestroyed()) return
  try { win.setIgnoreMouseEvents(!!v, { forward: true }) } catch (e) {}
})
ipcMain.on('pet-quit', function () { try { app.quit() } catch (e) {} })

const locked = app.requestSingleInstanceLock()
if (!locked) { C.log('single-instance lock not acquired; quitting (another helper may hold it)'); app.quit() } else {
  app.on('second-instance', function () { if (win && !win.isDestroyed()) { try { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver') } catch (e) {} } })
  app.whenReady().then(function () {
    C.log('ready electron=' + process.versions.electron + ' home=' + C.DSH_HOME)
    server = startServer({
      onReady: function (err, port, srv) {
        if (err) { C.log('cannot start server: ' + err.message); app.quit(); return }
        actualPort = port; server = srv; writeState(); createWindow(port)
      },
      onQuit: function () { try { app.quit() } catch (e) {} },
    })
  }).catch(function (e) { C.log('ready failed: ' + (e && e.message)); app.quit() })
  app.on('before-quit', clearState)
  app.on('will-quit', function () {
    clearState()
    if (topTimer) clearInterval(topTimer)
    if (server) { try { server.close() } catch (e) {} }
  })
  app.on('window-all-closed', function () { app.quit() })
}
