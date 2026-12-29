import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import server from '../../worker/index.ts'

const KEY = 'sk_the_server_key'
type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> }
let calls: Call[] = []
let upstream: (c: Call) => Response | Promise<Response>

beforeEach(() => {
  calls = []
  upstream = () => new Response('no', { status: 500 })
  vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string>; body?: string }) => {
    const call = { url, headers: init.headers, body: JSON.parse(init.body ?? '{}') as Record<string, unknown> }
    calls.push(call)
    return upstream(call)
  })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const meter = { take: vi.fn(), finish: vi.fn() }
const counters: string[] = []
const env = (over: object = {}) => {
  meter.take.mockReset().mockResolvedValue({ ok: true, ticket: 'ticket-1' })
  meter.finish.mockReset().mockResolvedValue(undefined)
  return {
    LIMIT: { limit: async () => ({ success: true }) },
    METER: { idFromName: (name: string) => name, get: (name: string) => (counters.push(name), meter) },
    ROOM: { idFromName: (name: string) => name, get: () => ({ fetch: async () => new Response('joined') }) },
    SIGN_SPEAK_API_KEY: KEY,
    MODEL_API_KEY: 'model-key',
    MODEL_URL: 'https://model.test/v1',
    MODEL_NAME: 'a-model',
    MINUTES_PER_DAY: '75',
    QUESTIONS_PER_DAY: '2000',
    ...over,
  } as unknown as Parameters<typeof server.fetch>[1]
}
const send = (path: string, body: unknown, e = env()) =>
  server.fetch(
    new Request(`https://example.test${path}`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.7' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }) as never,
    e,
  )
const code = async (r: Response) => [r.status, ((await r.json()) as { error: { code: string } }).error.code]

describe('opening a live session', () => {
  const minted = () => Response.json({ client_secret: { value: 'one-use' }, ice_servers: [{ urls: 'stun:x' }] })
  it('returns a one-use secret and never the key', async () => {
    upstream = minted
    const r = await send('/api/session', { mode: 'meeting', agreed: true })
    const text = await r.text()
    expect(JSON.parse(text)).toEqual({ secret: 'one-use', iceServers: [{ urls: 'stun:x' }], seconds: 360, ticket: 'ticket-1' })
    expect(text).not.toContain(KEY)
    expect(r.headers.get('Cache-Control')).toBe('no-store')
  })
  it('asks for signing and speech in one session, read line by line', async () => {
    upstream = minted
    await send('/api/session', { mode: 'meeting', agreed: true })
    expect(calls[0]!.body.session).toMatchObject({ modalities: ['slr', 'asr'], slr: { model: 'iris.5.gaze', continuous: true } })
  })
  it('needs the signer’s agreement, except for the sample signer', async () => {
    upstream = minted
    expect(await code(await send('/api/session', { mode: 'alone' }))).toEqual([400, 'agreement'])
    expect(calls).toHaveLength(0)
    expect((await send('/api/session', { mode: 'sample' })).status).toBe(200)
  })
  it('refuses an unknown kind of session before spending anything', async () => {
    const e = env()
    for (const mode of ['toString', 'other', 3, undefined])
      expect(await code(await send('/api/session', { mode, agreed: true }, e))).toEqual([400, 'mode'])
    expect(meter.take).not.toHaveBeenCalled()
  })
  it('stops at the day’s minutes without calling Sign-Speak', async () => {
    const e = env()
    meter.take.mockResolvedValue({ ok: false, reason: 'day' })
    expect(await code(await send('/api/session', { mode: 'sample' }, e))).toEqual([429, 'day'])
    meter.take.mockResolvedValue({ ok: false, reason: 'visitor' })
    expect(await code(await send('/api/session', { mode: 'sample' }, e))).toEqual([429, 'visitor'])
    expect(calls).toHaveLength(0)
  })
  it('says so when Sign-Speak refuses, or no key is set', async () => {
    expect(await code(await send('/api/session', { mode: 'sample' }))).toEqual([502, 'sign_speak'])
    expect(await code(await send('/api/session', { mode: 'sample' }, env({ SIGN_SPEAK_API_KEY: undefined })))).toEqual([503, 'no_key'])
  })
  it('gives the minutes back when the session could not open', async () => {
    const refused = env()
    await send('/api/session', { mode: 'meeting', agreed: true }, refused)
    expect(meter.finish.mock.calls).toEqual([['ticket-1']])
    upstream = () => Promise.reject(new Error('timeout'))
    expect(await code(await send('/api/session', { mode: 'meeting', agreed: true }, env()))).toEqual([502, 'upstream'])
    expect(meter.finish.mock.calls).toEqual([['ticket-1']])
  })
  it('hands a finished session’s ticket back to the meter', async () => {
    const e = env()
    await send('/api/session/end', { ticket: 'ticket-1' }, e)
    await send('/api/session/end', { ticket: 'x'.repeat(41) }, e)
    await send('/api/session/end', {}, e)
    expect(meter.finish.mock.calls).toEqual([['ticket-1']])
  })
})

describe('reading the meaning', () => {
  const lines = { signed: 'We finished in 14 weeks.', heard: [{ id: 'v1', text: 'We finished in 40 weeks.' }] }
  const reply = (content: string) => () => Response.json({ choices: [{ message: { content } }] })
  it('returns the model’s answer once it has the agreed shape', async () => {
    upstream = reply('{"voiced":["v1","v9"],"differences":[]}')
    expect(await (await send('/api/meaning', lines)).json()).toEqual({ voiced: ['v1'], differences: [] })
    expect(calls[0]!.url).toBe('https://model.test/v1/chat/completions')
    expect(calls[0]!.body).toMatchObject({ model: 'a-model', temperature: 0 })
  })
  it('gives up when no try has the agreed shape, so the page falls back to the fixed rules', async () => {
    vi.useFakeTimers()
    upstream = reply('Sorry.')
    const r = send('/api/meaning', lines)
    await vi.advanceTimersByTimeAsync(9000)
    expect(await code(await r)).toEqual([502, 'upstream'])
    expect(calls).toHaveLength(3)
    vi.useRealTimers()
  })
  it.each([
    [{ ...lines, signed: '' }],
    [{ ...lines, signed: 'x'.repeat(601) }],
    [{ ...lines, heard: 'v1' }],
    [{ ...lines, heard: Array(13).fill(lines.heard[0]) }],
    [{ ...lines, heard: [{ id: 'v1' }] }],
    [{ ...lines, heard: [null] }],
    ['not json'],
    ['['.repeat(20_001)],
  ])('refuses lines that are missing, malformed or too long (%#)', async (body) => {
    expect(await code(await send('/api/meaning', body))).toEqual([400, 'lines'])
    expect(calls).toHaveLength(0)
  })
  it('takes each question from the day’s count, and asks nothing once it is used up', async () => {
    upstream = reply('{"voiced":[],"differences":[]}')
    const e = env()
    counters.length = 0
    await send('/api/meaning', lines, e)
    expect(counters).toEqual(['questions-apac'])
    expect(meter.take).toHaveBeenCalledWith('203.0.113.7', 1, 2000, true)
    calls = []
    meter.take.mockResolvedValue({ ok: false, reason: 'day' })
    expect(await code(await send('/api/meaning', lines, e))).toEqual([429, 'day'])
    expect(calls).toHaveLength(0)
  })
  it('says no model is set up when there is no key', async () => {
    expect(await code(await send('/api/meaning', lines, env({ MODEL_API_KEY: undefined })))).toEqual([503, 'no_model'])
  })
})

describe('a heard line, signed by the avatar', () => {
  const clip = (status: string, output?: object) => Response.json({ id: 'gen_1', status, output })
  it('answers with the clip’s address once it is ready', async () => {
    vi.useFakeTimers()
    const states = [clip('queued'), clip('in_progress'), clip('completed', { url: 'https://clips.test/a.mp4' })]
    upstream = () => states.shift()!
    const e = env()
    const r = send('/api/signed', { text: ' We finished in 40 weeks. ' }, e)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await (await r).json()).toEqual({ src: 'https://clips.test/a.mp4' })
    expect(calls[0]!.body).toMatchObject({ input: { text: 'We finished in 40 weeks.' } })
    expect(calls.slice(1).map((c) => c.url)).toEqual(Array(2).fill('https://api.sign-speak.com/v1/sign/generations/gen_1'))
    expect(meter.take).toHaveBeenCalledWith('203.0.113.7', 0.1, 75, true)
    vi.useRealTimers()
  })
  it('says so when the clip fails, never comes, or was refused', async () => {
    upstream = () => clip('failed')
    expect(await code(await send('/api/signed', { text: 'Hello.' }))).toEqual([502, 'sign_speak'])
    upstream = () => new Response('no', { status: 500 })
    expect(await code(await send('/api/signed', { text: 'Hello.' }))).toEqual([502, 'sign_speak'])
    vi.useFakeTimers()
    upstream = () => clip('queued')
    const r = send('/api/signed', { text: 'Hello.' })
    await vi.advanceTimersByTimeAsync(25_000)
    expect(await code(await r)).toEqual([502, 'sign_speak'])
    vi.useRealTimers()
  })
  it('spends nothing on an empty or long text, or when the day is used up', async () => {
    const e = env()
    for (const text of ['', ' ', 'x'.repeat(301), 7]) expect(await code(await send('/api/signed', { text }, e))).toEqual([400, 'text'])
    expect(meter.take).not.toHaveBeenCalled()
    meter.take.mockResolvedValue({ ok: false, reason: 'day' })
    for (const path of ['/api/signed', '/api/speech']) expect(await code(await send(path, { text: 'Hello.' }, e))).toEqual([429, 'day'])
    expect(calls).toHaveLength(0)
    expect(await code(await send('/api/signed', { text: 'Hello.' }, env({ SIGN_SPEAK_API_KEY: undefined })))).toEqual([503, 'no_key'])
  })
})

describe('a voice clip, written down', () => {
  const clip = (e = env(), sound = new Uint8Array([73, 68, 51])) =>
    server.fetch(
      new Request('https://example.test/api/heard', {
        method: 'POST',
        body: sound,
        headers: { 'CF-Connecting-IP': '203.0.113.7' },
      }) as never,
      e,
    )
  it('answers with the words', async () => {
    upstream = () => Response.json({ id: 'tr_1', status: 'completed', text: 'We finished in 40 weeks.' })
    expect(await (await clip()).json()).toEqual({ text: 'We finished in 40 weeks.' })
    expect(calls[0]!.url).toBe('https://api.sign-speak.com/v1/audio/transcriptions')
    expect(calls[0]!.body).toEqual({ model: 'asr.1', input: { data: 'SUQz', mime_type: 'audio/mpeg' } })
    expect(meter.take).toHaveBeenCalledWith('203.0.113.7', 0.05, 75, true)
  })
  it('says so when nothing was heard or the clip was refused', async () => {
    upstream = () => Response.json({ id: 'tr_1', status: 'completed', text: '' })
    expect(await code(await clip())).toEqual([502, 'sign_speak'])
    upstream = () => new Response('no', { status: 500 })
    expect(await code(await clip())).toEqual([502, 'sign_speak'])
  })
  it('spends nothing on an empty or long clip, or when the day is used up', async () => {
    const e = env()
    for (const n of [0, 300_001]) expect(await code(await clip(e, new Uint8Array(n)))).toEqual([400, 'sound'])
    expect(meter.take).not.toHaveBeenCalled()
    meter.take.mockResolvedValue({ ok: false, reason: 'day' })
    expect(await code(await clip(e))).toEqual([429, 'day'])
    expect(calls).toHaveLength(0)
    expect(await code(await clip(env({ SIGN_SPEAK_API_KEY: undefined })))).toEqual([503, 'no_key'])
  })
})

describe('the other addresses', () => {
  it('says a short line aloud, and nothing longer', async () => {
    upstream = () => new Response('mp3')
    const r = await send('/api/speech', { text: 'We finished in 40 weeks.' })
    expect([r.headers.get('Content-Type'), await r.text()]).toEqual(['audio/mpeg', 'mp3'])
    for (const text of ['', '  ', 'x'.repeat(301), 4]) expect((await send('/api/speech', { text })).status).toBe(400)
    upstream = () => new Response('no', { status: 500 })
    expect((await send('/api/speech', { text: 'Hello.' })).status).toBe(502)
    expect((await send('/api/speech', { text: 'Hello.' }, env({ SIGN_SPEAK_API_KEY: undefined }))).status).toBe(503)
  })
  it('reports a misread line to Sign-Speak in the signer’s words', async () => {
    upstream = () => Response.json({})
    expect((await send('/api/misreading', { segment: 'seg_a1', correction: ' I led it. ' })).status).toBe(200)
    expect(calls[0]!.body).toEqual({ segment_id: 'seg_a1', rating: 'bad', correction: 'I led it.' })
    expect(await code(await send('/api/misreading', { segment: '../x', correction: 'a' }))).toEqual([400, 'segment'])
    expect(await code(await send('/api/misreading', { segment: 'seg_a1', correction: '' }))).toEqual([400, 'correction'])
    upstream = () => new Response('no', { status: 500 })
    expect((await send('/api/misreading', { segment: 'seg_a1', correction: 'a' })).status).toBe(502)
    expect((await send('/api/misreading', { segment: 'seg_a1', correction: 'a' }, env({ SIGN_SPEAK_API_KEY: '' }))).status).toBe(503)
  })
  it('opens a room only with a valid code, over a WebSocket', async () => {
    const join = (path: string, headers = {}) => server.fetch(new Request(`https://example.test${path}`, { headers }) as never, env())
    expect((await join('/api/room/AEIOU1', { Upgrade: 'websocket' })).status).toBe(400)
    expect((await join('/api/room/BCDFGH')).status).toBe(426)
    expect(await (await join('/api/room/BCDFGH', { Upgrade: 'websocket' })).text()).toBe('joined')
  })
  it('slows down a visitor who sends too much', async () => {
    const e = env({ LIMIT: { limit: async () => ({ success: false }) } })
    expect(await code(await send('/api/session', { mode: 'sample' }, e))).toEqual([429, 'slow_down'])
  })
  it('reports its health and refuses unknown addresses', async () => {
    const health = await server.fetch(new Request('https://example.test/api/health') as never, env({ MODEL_API_KEY: undefined }))
    expect(await health.json()).toEqual({ status: 'ok', live: true, meaning: false })
    expect((await send('/api/other', {})).status).toBe(404)
  })
})
