// Intercept before DSH's document handlers. React's delegated drop callback
// won't run after capture, so route only the active reference zone directly.
export function guardVoiceDrag(dialog, zoneRef) {
  const win = dialog.ownerDocument.defaultView
  const events = ['dragenter', 'dragover', 'dragleave', 'drop']
  function intercept(e) {
    if (!dialog.open) return
    e.preventDefault()
    e.stopImmediatePropagation()
    const zone = zoneRef.current
    const inside = zone && e.composedPath().includes(zone.node)
    const data = e.dataTransfer
    if (e.type === 'drop') {
      zone?.highlight(false)
      if (inside && data?.files.length) zone.pick(data.files)
    } else if (e.type === 'dragleave') {
      if (!inside || !zone.node.contains(e.relatedTarget)) zone?.highlight(false)
    } else {
      const accept = Boolean(inside && data?.types.includes('Files'))
      if (data) data.dropEffect = accept ? 'copy' : 'none'
      zone?.highlight(accept)
    }
  }
  for (const type of events) win.addEventListener(type, intercept, { capture: true })
  return () => {
    for (const type of events) win.removeEventListener(type, intercept, { capture: true })
  }
}
