import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { mergeManifest } from '../../assets/src/shared/voice-manifest.js'

const valid = name => typeof name === 'string' && /^[a-f0-9-]{36}\.wav$/.test(name)

// One writer (host); desktop helper only reads atomic manifest snapshots.
export function createVoiceStorage(home) {
  const root = path.join(home, 'closure-pet-voice')
  const index = path.join(root, 'manifest.json')
  function read() {
    try {
      const data = JSON.parse(fs.readFileSync(index, 'utf8'))
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid voice manifest')
      return Object.assign(Object.create(null), data)
    } catch (e) {
      if (e.code === 'ENOENT') return Object.create(null)
      throw e
    }
  }
  function file(dir, name) {
    if (!valid(name)) throw Error('Invalid voice file')
    return path.join(root, dir, name)
  }
  function change(text, lang, action, bytes, ms, translation) {
    if (typeof text !== 'string' || !text.trim() || !['zh', 'ja'].includes(lang)) throw Error('Invalid voice key')
    const data = read()
    const row = data[text] ||= {}
    const old = row[lang]
    if (!old && action !== 'put') return false
    const backup = lang + 'Original'
    if (action === 'rollback') {
      bytes = fs.readFileSync(file('originals', row[backup]))
      ms = row[backup + 'Ms']
    }
    const obsolete = [], created = []
    if (old) obsolete.push(file('generated', old))
    const tmp = index + '.' + randomUUID()
    function save(dir) {
      const name = randomUUID() + '.wav'
      const dest = file(dir, name)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      created.push(dest)
      fs.writeFileSync(dest, bytes)
      return name
    }
    try {
      if (action === 'delete') {
        obsolete.push(file('originals', row[backup]))
        for (const key of [lang, backup]) { delete row[key]; delete row[key + 'Ms'] }
        if (lang === 'ja') { delete row.textJa; delete row.originalJa }
        if (!row.zh && !row.ja) delete data[text]
      } else {
        if (!Buffer.isBuffer(bytes) || !bytes.length || !Number.isFinite(ms) || ms <= 0) throw Error('Invalid clip')
        if (lang === 'ja') {
          if (action === 'rollback') row.textJa = row.originalJa
          else if (translation) row.textJa = translation
          if (!old) row.originalJa = row.textJa
        }
        if (!old) {
          row[backup] = save('originals')
          row[backup + 'Ms'] = ms
        }
        row[lang] = save('generated')
        row[lang + 'Ms'] = ms
      }
      fs.writeFileSync(tmp, JSON.stringify(data))
      fs.renameSync(tmp, index)
    } catch (e) {
      for (const name of [...created, tmp]) fs.rmSync(name, { force: true })
      throw e
    }
    for (const name of obsolete) {
      try { fs.rmSync(name, { force: true }) } catch (e) { console.warn('Voice cleanup:', e.code) }
    }
    return true
  }
  function list(builtin = {}) {
    const data = read()
    for (const row of Object.values(data)) {
      for (const lang of ['zh', 'ja']) {
        if (!valid(row[lang]) || !fs.existsSync(file('generated', row[lang]))) delete row[lang]
      }
    }
    return mergeManifest(builtin, data)
  }
  return {
    root, list,
    get: text => list()[text],
    put: (text, lang, bytes, ms, translation) => change(text, lang, 'put', bytes, ms, translation),
    remove: (text, lang) => change(text, lang, 'delete'),
    rollback: (text, lang) => change(text, lang, 'rollback'),
    audio: name => fs.promises.readFile(file('generated', name)),
  }
}
