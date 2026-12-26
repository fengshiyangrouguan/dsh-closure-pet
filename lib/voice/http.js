import { createVoiceStorage } from './storage.js'
import { URL_PREFIX } from '../../assets/src/shared/protocol.js'

export const voiceBase = URL_PREFIX + '/voice/'
export function voiceHandler(home) {
  const storage = createVoiceStorage(home)
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (status, type, data) => {
      res.statusCode = status
      res.setHeader('Content-Type', type)
      res.end(data)
    }
    if (req.method !== 'GET') return send(405, 'text/plain', '')
    try {
      const url = new URL(req.url, 'http://localhost').pathname
      if (url === voiceBase + 'manifest.json') return send(200, 'application/json', JSON.stringify(storage.list()))
      const prefix = voiceBase + 'audio/'
      if (url.startsWith(prefix)) {
        const name = url.slice(prefix.length)
        if (Object.values(storage.list()).some(row => row.zh === name || row.ja === name)) {
          return send(200, 'audio/wav', await storage.audio(name))
        }
      }
      return send(404, 'text/plain', '')
    } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, 'text/plain', '') }
  }
}
