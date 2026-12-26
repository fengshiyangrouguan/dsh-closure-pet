import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createPrts, parseVoiceTable } from '../lib/voice/prts.js'
import { voiceHandler, voiceBase } from '../lib/voice/http.js'

// Revision 445074: first entry, with the transcript shortened for this fixture.
const first = `{{#widget:VoiceTable}}{{VoiceTable|表格标题=语音记录
|语音key=char_4228_closur
|路径=日语:voice/char_4228_closur,中文-普通话:voice_cn/char_4228_closur,韩语:voice_kr/char_4228_closur,英语:voice_en/char_4228_closur
|标题1=任命助理
|台词1={{VoiceData/word|中文|动力层的基站故障了}}{{VoiceData/word|日文|}}
|语音1=CN_001.wav
|触发类型1=HOME_PLACE
`
const fixture =
  first +
  `|语音34=CN_034.wav
|标题34=戳一下
|台词34={{VoiceData/word|中文|测试}}{{VoiceData/word|日文|  }}
|标题17=编入队伍
|语音17=CN_017.wav
|标题52=测试条目
|语音52=extra.wav
|台词52={{VoiceData/word|日文|テスト}}{{VoiceData/word|中文|另一个测试}}
|标题53=缺文件
}}
|语音53=outside.wav`
const reply = () => Response.json({ parse: { wikitext: { '*': fixture } } })

test('VoiceTable parses actual numbered fields, missing translations and non-contiguous IDs', () => {
  const rows = parseVoiceTable(fixture)
  assert.deepEqual(
    rows.map((r) => r.id),
    [1, 17, 34, 52],
  )
  assert.deepEqual(rows[0], {
    id: 1,
    title: '任命助理',
    filename: 'CN_001.wav',
    trigger: 'HOME_PLACE',
    transcripts: { zh: '动力层的基站故障了', ja: null },
  })
  assert.deepEqual(rows[1].transcripts, { zh: null, ja: null })
  assert.equal(rows[2].transcripts.ja, null)
  assert.equal(rows[3].transcripts.ja, 'テスト')
  assert.deepEqual(parseVoiceTable(first), [])
  assert.deepEqual(parseVoiceTable('<!-- ' + fixture + ' -->'), [])
})

test('metadata only: fixed GET, plugin UA, concurrent coalescing and 10 minute expiration', async () => {
  let count = 0,
    clock = 0
  const load = createPrts({
    now: () => clock,
    fetcher: async (url, opts) => {
      count++
      const target = new URL(url)
      assert.equal(target.origin + target.pathname, 'https://prts.wiki/api.php')
      assert.deepEqual(Object.fromEntries(target.searchParams), {
        action: 'parse',
        page: '可露希尔/语音记录',
        prop: 'wikitext',
        format: 'json',
      })
      assert.equal(opts.method || 'GET', 'GET')
      assert.equal(opts.headers['User-Agent'], 'dsh-closure-pet/3.4')
      assert.equal(opts.redirect, 'error')
      return reply()
    },
  })
  await Promise.all([load(), load()])
  clock = 599999
  await load()
  assert.equal(count, 1)
  clock++
  await load()
  assert.equal(count, 2)
})

test('timeout, offline, rejected and invalid data do not poison cache', async () => {
  const replies = [
    async (_, { signal }) => {
      await once(signal, 'abort')
      signal.throwIfAborted()
    },
    () => {
      throw Error('offline')
    },
    () => new Response('', { status: 403 }),
    () => Response.json({ error: {} }),
    reply,
  ]
  const load = createPrts({ timeoutMs: 10, fetcher: (...args) => replies.shift()(...args) })
  const keepAlive = setTimeout(() => {}, 2000)
  try {
    for (const code of ['PRTS_TIMEOUT', 'PRTS_UNAVAILABLE', 'PRTS_UNAVAILABLE', 'PRTS_INVALID_TABLE']) {
      await assert.rejects(load(), { publicCode: code })
    }
    assert.equal((await load()).length, 4)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('PRTS HTTP route is host-only, read-only and never accepts a source URL', async (t) => {
  let count = 0
  for (const readOnly of [false, true]) {
    const server = createServer(
      voiceHandler('unused', {
        readOnly,
        prts: {
          fetcher: async () => {
            count++
            return reply()
          },
        },
      }),
    )
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const origin = 'http://127.0.0.1:' + server.address().port
    const url = origin + voiceBase + 'prts'
    const res = await fetch(url + '?url=unused')
    assert.equal(res.status, readOnly ? 403 : 200)
    if (!readOnly) assert.deepEqual((await res.json()).items, parseVoiceTable(fixture))
    assert.equal((await fetch(url, { method: 'POST', headers: { origin } })).status, readOnly ? 403 : 405)
  }
  assert.equal(count, 1)
})
