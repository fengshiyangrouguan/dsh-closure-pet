// 右键菜单与副面板共享控件，样式限定在桌宠内，避免影响宿主页面。
export const panelStyle = `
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
`

export function el(parent, tag, cls = '', text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  parent.appendChild(node)
  return node
}

export function button(parent, text, onClick, cls = '') {
  const b = el(parent, 'button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

export function row(parent, label) {
  const line = el(parent, 'div', 'cm-line cm-row')
  el(line, 'span', '', label)
  return line
}

export function controls(read, write, syncs) {
  function toggle(parent, label, key) {
    const b = button(row(parent, label), '', () => write(key, !read()[key]), 'cm-switch')
    b.setAttribute('aria-label', label)
    syncs.push(() => b.setAttribute('aria-pressed', String(!!read()[key])))
    return b
  }

  function segment(parent, label, key, choices) {
    const wrap = el(row(parent, label), 'div', 'cm-seg')
    for (const [value, text] of choices) {
      const b = button(wrap, text, () => write(key, value))
      syncs.push(() => b.setAttribute('aria-pressed', String(read()[key] === value)))
    }
  }

  function range(parent, label, key, min = 0, max = 1, step = 0.05) {
    const wrap = row(parent, label)
    const labelNode = wrap.firstChild || wrap.children[0]
    if (labelNode) labelNode.style.marginRight = 'auto'
    const slider = el(wrap, 'input')
    const output = el(wrap, 'output')
    Object.assign(slider, { type: 'range', min, max, step })
    slider.setAttribute('aria-label', label)
    slider.addEventListener('input', () => write(key, Number(slider.value), false))
    syncs.push(() => {
      slider.value = read()[key]
      output.textContent = Math.round(Number(slider.value) * (max > 10 ? 1 : 100)) + '%'
    })
    return slider
  }
  return { toggle, range, segment }
}
