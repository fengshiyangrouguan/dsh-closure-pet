// 独立桌面副窗引导（Electron renderer）。
// 不依赖 DSH 的 __ModuleLoader__ / slots / React，直接把桌宠挂到全屏透明窗里；
// 并通过 preload 暴露的桥，按鼠标是否悬停在桌宠/UI 上动态切换点击穿透。
import { startPet } from './main.js'
import { installDesktopPointerRouting } from './desktop-pointer.js'

function boot() {
  var mount = document.createElement('div')
  mount.id = 'dsh-closure-pet-desktop-mount'
  document.body.appendChild(mount)

  try {
    startPet(mount, function () { return [] }, 'desktop')
    window.__dshDesktopPet = { ok: true }
  } catch (err) {
    var pre = document.createElement('pre')
    pre.id = 'pet-boot-error'
    pre.textContent = String((err && err.stack) || err)
    document.body.appendChild(pre)
    return
  }

  installDesktopPointerRouting({ window: window, document: document, bridge: window.__petDesktop || null })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
else boot()
