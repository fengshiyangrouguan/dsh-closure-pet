import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { check, isId } from './validation.js'

// Resolve existing ancestors too (the destination need not exist yet).
function canonical(dir) {
  try { return fs.realpathSync.native(dir) } catch (e) {
    if (e.code !== 'ENOENT' || path.dirname(dir) === dir) throw e
    check(!fs.lstatSync(dir, { throwIfNoEntry: false }), 'UNSAFE_LINK')
    return path.join(canonical(path.dirname(dir)), path.basename(dir))
  }
}
export function validateRoot(home, root) {
  check(typeof root === 'string' && path.isAbsolute(root), 'INVALID_ROOT')
  const target = canonical(path.resolve(root))
  const data = canonical(path.resolve(home, 'closure-pet-voice'))
  const contains = (a, b) => {
    const rel = path.relative(a, b)
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)
  }
  check(!contains(target, data) && !contains(data, target), 'DATA_OVERLAP')
  check(path.relative(root, target) === '' && !fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink(), 'UNSAFE_LINK')
  return target
}

export async function probe(root, signal) {
  const disk = await fs.promises.statfs(path.dirname(root))
  const warnings = []
  if (/[^\x00-\x7f]/.test(root)) warnings.push('NON_ASCII_PATH')
  if (/\s/.test(root)) warnings.push('SPACES_IN_PATH')
  const freeBytes = disk.bavail * disk.bsize
  if (freeBytes < 30 * 1024 ** 3) warnings.push('LOW_DISK')
  const availableMemory = os.freemem()
  if (availableMemory < 8 * 1024 ** 3) warnings.push('LOW_MEMORY')
  let gpu = []
  if (process.platform === 'win32') {
    try {
      const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe')
      const { stdout } = await promisify(execFile)(exe, ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader'],
        { windowsHide: true, timeout: 4000, signal, maxBuffer: 16384 })
      gpu = stdout.trim().split(/\r?\n/).filter(Boolean)
    } catch { warnings.push('NVIDIA_UNAVAILABLE') }
  }
  return { platform: process.platform, release: os.release(), arch: process.arch, cpu: os.cpus()[0]?.model,
    cores: os.cpus().length, availableMemory, freeBytes, gpu, warnings }
}

// Desktop main process issues a single-use ticket. Only the host consumes it.
export function issueDirectory(home, parent) {
  const id = randomUUID()
  const root = validateRoot(home, path.join(fs.realpathSync.native(parent), 'closure-voice-engine'))
  fs.mkdirSync(home, { recursive: true })
  fs.writeFileSync(path.join(home, '.voice-selection.json'), JSON.stringify({ id, root, expires: Date.now() + 120000 }), { mode: 0o600 })
  return id
}
export function consumeDirectory(home, id) {
  const file = path.join(home, '.voice-selection.json')
  check(isId(id) && fs.existsSync(file), 'INVALID_TICKET', 403)
  const ticket = JSON.parse(fs.readFileSync(file))
  check(ticket.id === id && Date.now() < ticket.expires, 'INVALID_TICKET', 403)
  fs.unlinkSync(file)
  return validateRoot(home, ticket.root)
}

export async function mockRunner(stage, { signal }) {
  signal.throwIfAborted()
  await new Promise(resolve => setTimeout(resolve, 20))
  signal.throwIfAborted()
}

// Short test tone, not speech. No model, subprocess or network.
export async function mockAdapter({ signal, progress }) {
  signal.throwIfAborted()
  progress(50)
  const wav = Buffer.alloc(44 + 16000)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28)
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(16000, 40)
  for (let i = 0; i < 8000; i++) wav.writeInt16LE(Math.round(2000 * Math.sin(i * Math.PI / 20)), 44 + i * 2)
  return wav
}
