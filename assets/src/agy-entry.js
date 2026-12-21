// agy-closure-pet client entry: mounts the pet directly into the Antigravity window (injected via CDP).
import { startPet } from './main.js'

;(function () {
  var mountEl = document.createElement('div')
  mountEl.id = 'agy-closure-pet-mount'
  mountEl.style.cssText = 'display:contents'
  ;(document.body || document.documentElement).appendChild(mountEl)
  var dispose = startPet(mountEl, undefined)
  window.__agyClosurePetDispose = function () {
    try { if (typeof dispose === 'function') dispose() } catch (e) {}
    if (mountEl.parentNode) mountEl.parentNode.removeChild(mountEl)
  }
})()
