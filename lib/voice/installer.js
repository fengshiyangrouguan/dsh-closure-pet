import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, isId } from './validation.js'
import { probe, validateRoot, mockRunner } from './engine.js'

const stages = ['preflight', 'source', 'environment', 'dependencies', 'model', 'verify']
export function createInstaller(home, { runner = mockRunner, inspect = probe, checkpoint = '.voice-engine.json' } = {}) {
  const file = path.join(home, checkpoint)
  const empty = () => ({ state: 'absent', completed: [] })
  let record = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : empty()
  let controller, task
  if (stages.includes(record.state)) record.state = 'paused'
  if (record.state === 'uninstalling') record.state = 'failed'
  function save(state, error = null) {
    record.state = state
    record.error = error
    fs.mkdirSync(home, { recursive: true })
    fs.writeFileSync(file + '.tmp', JSON.stringify(record))
    fs.renameSync(file + '.tmp', file)
  }
  function status() {
    if (record.state === 'ready') {
      try {
        const root = owned()
        check(stages.every(stage => {
          const marker = path.join(root, '.' + stage + '.done')
          return fs.lstatSync(marker, { throwIfNoEntry: false })?.isFile() && fs.readFileSync(marker, 'utf8') === record.owner
        }), 'CHECKPOINT_MISSING')
      } catch { save('failed', 'CHECKPOINT_MISSING') }
    }
    const { root, owner, ...info } = record
    return structuredClone({ ...info, mock: runner === mockRunner, progress: Math.floor(record.completed.length * 100 / stages.length) })
  }
  function owned() {
    const root = validateRoot(home, record.root)
    check(path.basename(root) === 'closure-voice-engine', 'INVALID_ROOT')
    const marker = path.join(root, '.voice-owner')
    check(isId(record.owner) && fs.lstatSync(marker, { throwIfNoEntry: false })?.isFile() &&
      fs.readFileSync(marker, 'utf8') === record.owner, 'NOT_OWNED', 409)
    return root
  }
  const stamp = stage => path.join(owned(), '.' + stage + '.done')
  async function run(signal) {
    try {
      const root = owned()
      const completed = record.completed.slice()
      for (const stage of stages) {
        signal.throwIfAborted()
        const marker = stamp(stage)
        const index = stages.indexOf(stage)
        if (stage !== 'preflight' && completed[index] === stage &&
            fs.lstatSync(marker, { throwIfNoEntry: false })?.isFile() && fs.readFileSync(marker, 'utf8') === record.owner) {
          continue
        }
        if (stage !== 'preflight') {
          completed.length = 0 // invalidate later stages too
          record.completed = stages.slice(0, index)
        }
        save(stage)
        if (stage === 'preflight') {
          record.environment = await inspect(root, signal)
          const { platform, arch } = record.environment
          check(platform === 'win32' && arch === 'x64', 'UNSUPPORTED_PLATFORM')
        }
        signal.throwIfAborted()
        const partial = path.join(owned(), '.' + stage + '.part')
        try {
          if (fs.existsSync(partial)) fs.unlinkSync(partial)
          await runner(stage, { root, signal, partial })
          signal.throwIfAborted()
          owned()
          if (fs.existsSync(partial)) fs.unlinkSync(partial)
          fs.writeFileSync(partial, record.owner, { flag: 'wx' })
          fs.renameSync(partial, marker)
          if (!record.completed.includes(stage)) record.completed.push(stage)
        } finally {
          owned()
          if (fs.existsSync(partial)) fs.unlinkSync(partial)
        }
      }
      signal.throwIfAborted()
      save('ready')
    } catch (e) {
      save(signal.aborted ? 'paused' : 'failed', signal.aborted ? null : e.publicCode || 'STAGE_FAILED')
    } finally { controller = null }
  }
  function start() {
    controller = new AbortController()
    task = run(controller.signal)
    task.catch(() => { record.state = 'failed'; record.error = 'CHECKPOINT_IO' })
    return status()
  }
  function install(dir) {
    check(record.state === 'absent', 'ALREADY_INSTALLED', 409)
    const root = validateRoot(home, dir)
    check(path.basename(root) === 'closure-voice-engine', 'INVALID_ROOT')
    check(!fs.existsSync(root), 'ROOT_EXISTS', 409)
    fs.mkdirSync(root)
    const owner = randomUUID()
    try { fs.writeFileSync(path.join(root, '.voice-owner'), owner, { flag: 'wx' }) }
    catch (e) { fs.rmdirSync(root); throw e }
    record = { ...empty(), root, owner }
    return start()
  }
  async function uninstall() {
    check(!controller && ['ready','paused','failed'].includes(record.state), 'INVALID_STATE', 409)
    const root = owned()
    record.removing = true
    save('uninstalling')
    try {
      const allowed = new Set(['.voice-owner', ...stages.map(stage => '.' + stage + '.done')])
      check(fs.readdirSync(root).every(name => allowed.has(name)), 'UNMANAGED_FILES', 409)
      await runner('uninstalling', { root, signal: new AbortController().signal })
      owned()
      // Never recursively remove a selected directory. Only fixed, owned mock files.
      for (const stage of stages) {
        const marker = stamp(stage)
        if (fs.existsSync(marker)) {
          check(fs.lstatSync(marker).isFile() && fs.readFileSync(marker, 'utf8') === record.owner, 'NOT_OWNED', 409)
          fs.unlinkSync(marker)
        }
      }
      check(fs.readdirSync(root).length === 1, 'UNMANAGED_FILES', 409)
      fs.unlinkSync(path.join(root, '.voice-owner'))
      fs.rmdirSync(root)
      record = empty()
      save('absent')
      return status()
    } catch (e) { save('failed', e.publicCode || 'UNINSTALL_FAILED'); throw e }
  }
  return { status, install, uninstall, wait: () => task,
    retry() {
      check(!record.removing && ['failed', 'paused'].includes(record.state), 'INVALID_STATE', 409)
      owned()
      return start()
    },
    cancel() { check(controller, 'NOT_RUNNING', 409); controller.abort(); return status() },
  }
}
