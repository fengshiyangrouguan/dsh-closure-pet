'use strict'
// 副窗渲染进程桥：contextIsolation 下只暴露最小的鼠标穿透/计时提醒/退出接口。
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('__petDesktop', {
  isDesktop: true,
  selectVoiceDirectory() { return ipcRenderer.invoke('pet-voice-directory') },
  setIgnore(v) {
    try { ipcRenderer.send('pet-set-ignore', !!v) } catch (e) { /* ignore */ }
  },
  notifyPomodoro(phase, minutes) {
    ipcRenderer.send('pet-pomodoro', phase, minutes)
  },
  quit() {
    try { ipcRenderer.send('pet-quit') } catch (e) { /* ignore */ }
  },
})
