import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { check, duration } from './validation.js'

export const engineRoot = 'D:\\ClosureVoice\\closure-voice-engine'
const cache = path.join(engineRoot, 'cache')
const supervisor = fileURLToPath(new URL('../../runtime/cosyvoice/supervisor.ps1', import.meta.url))

// The supervisor owns a kill-on-close Job Object. Do not release the serial
// queue until all inherited stdout/stderr handles have closed.
export function supervise(stage, { signal, work = cache, log = () => {} }) {
  signal.throwIfAborted()
  check(process.platform === 'win32', 'UNSUPPORTED_PLATFORM')
  const exe = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-File', supervisor, stage, work], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TEMP: cache, TMP: cache },
    })
    const stop = () => child.kill('SIGKILL')
    signal.addEventListener('abort', stop, { once: true })
    child.stdout.on('data', b => log(b.toString()))
    child.stderr.on('data', b => log(b.toString()))
    child.once('error', reject)
    child.once('close', code => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) reject(signal.reason)
      else if (code !== 0) reject(new Error('CosyVoice ' + stage + ' failed: ' + code))
      else resolve()
    })
  })
}

export async function realRunner(stage, { root, signal, log }) {
  check(root === engineRoot, 'FIXED_PREFIX_REQUIRED')
  check(stage !== 'uninstalling', 'EXTERNAL_ENGINE', 409)
  if (stage === 'preflight') return
  if (stage === 'source' && !fs.existsSync(path.join(root, 'env/conda-meta/history'))) {
    await supervise('environment', { signal, log })
  }
  await supervise(stage, { signal, log })
}

export function realAdapter({ device = 'cuda', fp16 = true, log } = {}) {
  async function generate({ reference, audio, textZh, textJa, lang, useTranscript, signal, progress }) {
    signal.throwIfAborted()
    check(reference.ms <= 30000, 'REFERENCE_TOO_LONG')
    const work = fs.mkdtempSync(path.join(cache, 'request-'))
    const input = path.join(work, 'reference.wav')
    const request = path.join(work, 'job.json')
    const output = path.join(work, 'output.wav')
    try {
      fs.writeFileSync(input, audio)
      fs.writeFileSync(request, JSON.stringify({ device, fp16, useTranscript: useTranscript === true, reference: input,
        text: lang === 'ja' ? textJa : textZh, transcript: reference.transcript }), 'utf8')
      progress(10)
      await supervise('infer', { signal, work, log })
      const result = fs.readFileSync(output)
      duration(result)
      return result
    } finally {
      for (const f of [input, request, output]) fs.rmSync(f, { force: true })
      fs.rmdirSync(work)
    }
  }
  generate.waitForExit = true
  return generate
}

// Explicit host opt-in only. Never let a browser install/delete an externally
// provisioned Conda environment or pass command-line arguments to the worker.
export function deployedEngine() {
  const ready = process.platform === 'win32' && fs.existsSync(path.join(cache, 'verify.ok')) && fs.existsSync(path.join(engineRoot, 'env/python.exe'))
  return { state: ready ? 'ready' : 'absent', mock: false, external: true }
}
