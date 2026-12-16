import { normalizePlateMetrics, PLATE_METRIC_GROUPS, PLATE_METRIC_IDS } from '../shared/protocol.js'
import { buildSegments } from './plate-format.js'

export function createPlateSettings(panel, settings, onChange, readSample, getSample, reposition) {
  let status
  const options = new Map()
  const groups = []

  function sync() {
    const selected = new Set(normalizePlateMetrics(settings.plateMetrics))
    for (const [id, { checkbox, card }] of options) {
      checkbox.checked = selected.has(id)
      card.style.borderColor = checkbox.checked ? '#858bff' : 'rgba(255,255,255,.14)'
      card.style.background = checkbox.checked ? 'rgba(125,134,255,.19)' : 'rgba(255,255,255,.04)'
    }
  }

  function build() {
    status = document.createElement('p')
    status.style.cssText = 'margin:8px 0 0;color:#b9c1d8'
    status.setAttribute('role', 'status')
    panel.appendChild(status)

    for (const [index, { label, metrics }] of PLATE_METRIC_GROUPS.entries()) {
      const heading = document.createElement('h3')
      heading.id = 'dsh-closure-pet-plate-group-' + index
      heading.textContent = label
      heading.style.cssText = 'font-size:12px;font-weight:600;margin:10px 0 5px;color:#b9c1d8'
      panel.appendChild(heading)
      const grid = document.createElement('div')
      grid.setAttribute('role', 'group')
      grid.setAttribute('aria-labelledby', heading.id)
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px'
      for (const [id, name] of metrics) {
        const card = document.createElement('label')
        card.style.cssText = 'display:flex;align-items:center;gap:5px;padding:5px 6px;min-height:22px;overflow-wrap:anywhere;border:1px solid;border-radius:5px;cursor:pointer'
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.value = id
        checkbox.style.cssText = 'margin:0;flex:none;accent-color:#858bff'
        checkbox.addEventListener('change', () => {
          settings.plateMetrics = [...options].filter(([, option]) => option.checkbox.checked).map(([key]) => key)
          sync()
          onChange()
        })
        const text = document.createElement('span')
        text.textContent = name
        card.appendChild(checkbox)
        card.appendChild(text)
        grid.appendChild(card)
        options.set(id, { checkbox, card })
      }
      panel.appendChild(grid)
      groups.push({ heading, grid, metrics })
    }
  }

  function update(sample, loading = false) {
    if (!status || panel.hidden) return
    const available = new Set(buildSegments(sample, PLATE_METRIC_IDS).map((segment) => segment.metric))
    for (const [id, { card }] of options) card.style.display = available.has(id) ? 'flex' : 'none'
    for (const { heading, grid, metrics } of groups) {
      const visible = metrics.some(([id]) => available.has(id))
      heading.style.display = visible ? 'block' : 'none'
      grid.style.display = visible ? 'grid' : 'none'
    }
    status.textContent = available.size ? '' : loading ? '正在读取硬件指标…' : '当前没有可用的硬件读数'
    status.style.display = available.size ? 'none' : 'block'
    reposition()
  }

  function open() {
    if (!status) build()
    sync()
    const sample = getSample?.()
    update(sample, !sample)
    readSample?.().then((next) => { if (!next && !getSample?.()) update(null) })
  }

  return { open, update }
}
