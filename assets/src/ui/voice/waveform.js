export function mono(buffer) {
  const samples = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / buffer.numberOfChannels
  }
  return samples
}

export function pcm16(samples, rate, start = 0, end = samples.length) {
  if (
    !Number.isInteger(rate) ||
    rate < 8000 ||
    rate > 48000 ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > samples.length ||
    end - start < rate / 100 ||
    end - start > rate * 120 ||
    (end - start) * 2 + 44 > 8388608
  )
    throw Error('选区需在 0.01–120 秒之间，且不超过 8 MiB')
  const bytes = new ArrayBuffer(44 + 2 * (end - start))
  const view = new DataView(bytes)
  const u32 = (offset, n) => view.setUint32(offset, n, true)
  const u16 = (offset, n) => view.setUint16(offset, n, true)
  const tag = (offset, str) => [...str].forEach((s, i) => view.setUint8(offset + i, s.charCodeAt(0)))
  tag(0, 'RIFF')
  u32(4, bytes.byteLength - 8)
  tag(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 1)
  u32(24, rate)
  u32(28, rate * 2)
  u16(32, 2)
  u16(34, 16)
  tag(36, 'data')
  u32(40, bytes.byteLength - 44)
  for (let i = start; i < end; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + (i - start) * 2, Math.round(v * (v < 0 ? 32768 : 32767)), true)
  }
  return bytes
}

// 10 ms RMS blocks; leave 60 ms on either side. Never remove internal pauses.
export function trimSilence(samples, rate) {
  const step = Math.max(1, Math.round(rate / 100))
  let first = -1,
    last = 0
  for (let i = 0; i < samples.length; i += step) {
    const stop = Math.min(samples.length, i + step)
    let power = 0
    for (let j = i; j < stop; j++) power += samples[j] ** 2
    if (power / (stop - i) < 0.0001) continue
    if (first < 0) first = i
    last = stop
  }
  return first < 0 ? null : [Math.max(0, first - step * 6), Math.min(samples.length, last + step * 6)]
}

export function moveEdge([a, b], edge, point, length, min) {
  return edge === 0
    ? [Math.max(0, Math.min(b - min, Math.round(point))), b]
    : [a, Math.min(length, Math.max(a + min, Math.round(point)))]
}

export function peaks(samples, width) {
  const heights = new Float32Array(width)
  for (let i = 0; i < samples.length; i++) {
    const x = Math.floor((i * width) / samples.length)
    heights[x] = Math.max(heights[x], Math.abs(samples[i]))
  }
  return heights
}

export function draw(canvas, heights, [a, b], length) {
  const ctx = canvas.getContext('2d')
  const left = (a * canvas.width) / length,
    right = (b * canvas.width) / length
  ctx.fillStyle = '#192234'
  ctx.fillRect(0, 0, canvas.width, 140)
  ctx.fillStyle = '#284c59'
  ctx.fillRect(left, 0, right - left, 140)
  heights.forEach((amp, x) => {
    ctx.fillStyle = x < left || x >= right ? '#52657b' : '#7be0cc'
    const y = Math.max(1, Math.round(amp * 68))
    ctx.fillRect(x, 70 - y, 1, y * 2)
  })
  ctx.fillStyle = '#ffcc72'
  for (const x of [left, right]) ctx.fillRect(Math.min(canvas.width - 4, x), 0, 4, 140)
}
