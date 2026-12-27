import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, duration, isId, language, text } from './validation.js'

export function createReferences(root) {
  const dir = path.join(root, 'references')
  function file(id, suffix) {
    check(isId(id), 'INVALID_REFERENCE')
    const name = path.join(dir, id + suffix)
    for (const entry of [root, dir, name]) {
      check(!fs.lstatSync(entry, { throwIfNoEntry: false })?.isSymbolicLink(), 'UNSAFE_LINK', 403)
    }
    return name
  }
  function get(id) {
    const name = file(id, '.json')
    check(fs.existsSync(name), 'REFERENCE_NOT_FOUND', 404)
    return JSON.parse(fs.readFileSync(name))
  }
  function audio(id) {
    get(id)
    return fs.readFileSync(file(id, '.wav'))
  }
  return {
    get, audio,
    list: () => fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.json')).map(n => get(n.slice(0, -5))) : [],
    add({ lang, transcript, wav }) {
      check(language(lang) && text(transcript), 'INVALID_REFERENCE')
      const id = randomUUID()
      const info = { id, lang, transcript: transcript.trim(), ms: duration(wav) }
      file(id, '.wav')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(file(id, '.wav'), wav, { flag: 'wx' })
      try { fs.writeFileSync(file(id, '.json'), JSON.stringify(info), { flag: 'wx' }) }
      catch (e) { fs.unlinkSync(file(id, '.wav')); throw e }
      return info
    },
    remove(id) {
      get(id)
      fs.unlinkSync(file(id, '.json'))
      fs.rmSync(file(id, '.wav'), { force: true })
      return { id }
    },
    importPrts() { check(false, 'PRTS_MANUAL_IMPORT_REQUIRED', 422) },
  }
}
