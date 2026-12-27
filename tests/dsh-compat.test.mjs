import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createRoutes } from '../lib/routes.js'
import { desktopLaunch } from '../lib/desktop.js'

const proxy = { host: 'pet.example:8443', origin: 'https://pet.example:8443' }
const peer = { signal: new AbortController().signal }
function config(t, connection = {}) {
  let handler
  const ctx = {
    get: () => connection,
    effect: fn => t.after(fn()),
    webServer: { register(route) {
      if (route.path === '/dsh-closure/config') handler = route.handler
      return () => {}
    } },
  }
  createRoutes({ ctx, store: { runtime: { settings: {} }, bump() {}, writeConfigNow() {} } })
  return async (headers, auth, method = 'PUT', remoteAddress = '127.0.0.1') => {
    const req = Object.assign(Readable.from([Buffer.from('{}')]), { headers, method, socket: { remoteAddress } })
    const res = { setHeader() {}, end() {} }
    await handler(req, res, auth)
    return res.statusCode
  }
}

test('DSH 0.2 still honors connection rejection even with a peer', async t => {
  let code = 401
  const call = config(t, { requestRejection: () => code })
  assert.equal(await call(proxy, peer), 401)
  code = false
  assert.equal(await call(proxy), 200)
})

test('DSH 0.3 accepts authenticated reverse proxy reads and writes, not an unauthenticated public host', async t => {
  const call = config(t)
  assert.equal(await call({ host: proxy.host }, peer, 'GET'), 200)
  assert.equal(await call(proxy, peer), 200)
  assert.equal(await call(proxy), 403)
  assert.equal(await call({ host: 'localhost:8080' }), 200)
  const rewritten = { ...proxy, host: '127.0.0.1:8080', 'x-forwarded-host': proxy.host }
  assert.equal(await call(rewritten, peer), 200)
  assert.equal(await call(rewritten, peer, 'POST', '192.0.2.1'), 403)
})

test('authenticated requests still reject foreign origins, mismatched ports and cross-site writes', async t => {
  const call = config(t)
  for (const headers of [
    { origin: 'https://evil.example', 'x-forwarded-host': 'evil.example' },
    { origin: 'https://pet.example' }, { origin: 'null' }, { origin: 'invalid' },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' },
  ]) assert.equal(await call({ ...proxy, ...headers }, peer), 403)
})

test('only Linux root gets the explicit sandbox fallback and warning', async () => {
  const logs = []
  const opts = { env: { WAYLAND_DISPLAY: 'wayland-0' }, getuid: () => 0, warn: m => logs.push(m),
    findDisplay: () => assert.fail('unexpected X11 probe') }
  assert.deepEqual((await desktopLaunch({ ...opts, platform: 'linux' })).args, ['--no-sandbox'])
  for (const platform of ['win32', 'darwin']) assert.deepEqual((await desktopLaunch({ ...opts, platform })).args, [])
  assert.deepEqual((await desktopLaunch({ ...opts, platform: 'linux', getuid: () => 1000 })).args, [])
  assert.equal(logs.length, 1)
  assert.match(logs[0], /root.*--no-sandbox/)
})

test('Linux uses detected X11 display only for the helper and skips headless launches', async () => {
  const logs = []
  const opts = { platform: 'linux', env: {}, getuid: () => 1000, warn: m => logs.push(m) }
  const found = await desktopLaunch({ ...opts, findDisplay: async () => ':7' })
  assert.equal(found.env.DISPLAY, ':7')
  assert.deepEqual(opts.env, {})
  assert.match(logs[0], /DISPLAY=:7/)
  const skipped = await desktopLaunch({ ...opts, findDisplay: async () => null })
  assert.match(skipped.error, /DISPLAY.*跳过/)
})
