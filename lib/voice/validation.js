export function check(condition, code, status = 400) {
  if (!condition) throw Object.assign(new Error(code), { publicCode: code, status })
}
export const isId = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
export const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000
export const language = lang => ['zh', 'ja'].includes(lang)
export const maxAudio = 8 * 1024 * 1024

// Only uncompressed, canonical mono PCM16. Reject ambiguous/truncated containers.
export function duration(wav) {
  check(Buffer.isBuffer(wav) && wav.length > 44, 'INVALID_WAV')
  check(wav.length <= maxAudio, 'AUDIO_TOO_LARGE', 413)
  const rate = wav.readUInt32LE(24)
  const bytes = wav.length - 44
  check(wav.toString('latin1', 0, 4) === 'RIFF' && wav.readUInt32LE(4) === wav.length - 8 &&
    wav.toString('latin1', 8, 16) === 'WAVEfmt ' && wav.readUInt32LE(16) === 16 &&
    wav.readUInt16LE(20) === 1 && wav.readUInt16LE(22) === 1 && rate >= 8000 && rate <= 48000 &&
    wav.readUInt32LE(28) === rate * 2 && wav.readUInt16LE(32) === 2 && wav.readUInt16LE(34) === 16 &&
    wav.toString('latin1', 36, 40) === 'data' && wav.readUInt32LE(40) === bytes && bytes % 2 === 0, 'INVALID_WAV')
  const ms = bytes * 500 / rate
  check(ms >= 10 && ms <= 120000, 'INVALID_DURATION')
  return Math.round(ms)
}
