import { question, parseAnswer, SYSTEM, type Answer } from '../src/core/prompt.ts'
import { isRoomCode } from '../src/core/room.ts'
import type { Voiced } from '../src/core/types.ts'
import type { Env } from './env.ts'
import { hedge } from './hedge.ts'

export { Meter } from './meter.ts'
export { Room } from './room.ts'

const SIGN_SPEAK = 'https://api.sign-speak.com/v1'

/** The ways the app opens a live session, and the longest each may last. */
const SESSIONS = {
  // A meeting: read continuously, line by line, while the room is heard in the same call.
  meeting: {
    minutes: 6,
    slr: { model: 'iris.5.gaze', fps: 30, continuous: true, sign_activity_detection: { enabled: true, autotrigger: false } },
  },
  // One sentence at a time, between a start and a stop: by the visitor, or by the sample signer.
  alone: { minutes: 1, slr: { model: 'iris.5.gaze', fps: 30 } },
  sample: { minutes: 1, slr: { model: 'iris.5.gaze', fps: 30 } },
} as const
type Mode = keyof typeof SESSIONS

/** With speech recognition and the avatar in one session, the avatar signs what the room hears, as it is heard. */
const AVATAR = { model: 'slg.3.sm', avatar: 'v2-subject-3', quality: 'veryfast' } as const

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const refuse = (status: number, code: string, message: string): Response => json({ error: { code, message } }, status)

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const route = `${request.method} ${url.pathname}`
    try {
      if (request.method === 'POST') {
        const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' })
        if (!success) return refuse(429, 'slow_down', 'Too many requests. Wait a minute.')
      }
      if (route === 'GET /api/health')
        return json({ status: 'ok', live: Boolean(env.SIGN_SPEAK_API_KEY), meaning: Boolean(env.MODEL_API_KEY) })
      if (route === 'POST /api/session') return await openSession(request, env)
      if (route === 'POST /api/session/end') return await endSession(request, env)
      if (route === 'POST /api/meaning') return await readMeaning(request, env)
      if (route === 'POST /api/speech') return await speak(request, env)
      if (route === 'POST /api/misreading') return await reportMisreading(request, env)
      if (request.method === 'GET' && url.pathname.startsWith('/api/room/')) return joinRoom(request, url, env)
    } catch (error) {
      console.error(route, error instanceof Error ? error.message : error)
      return refuse(502, 'upstream', 'The service behind this did not answer. Try again in a moment.')
    }
    return refuse(404, 'not_found', 'No such address.')
  },
} satisfies ExportedHandler<Env>

async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > 20_000) return {}
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const signSpeak = (env: Env, path: string, payload: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(SIGN_SPEAK + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SIGN_SPEAK_API_KEY}`, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  })

/** Mints a one-use secret for one live call. The key itself never leaves the server. */
async function openSession(request: Request, env: Env): Promise<Response> {
  if (!env.SIGN_SPEAK_API_KEY) return refuse(503, 'no_key', 'Live reading needs a Sign-Speak key on the server.')
  const { mode, agreed, signedBack } = await body(request)
  if (typeof mode !== 'string' || !Object.hasOwn(SESSIONS, mode)) return refuse(400, 'mode', 'Unknown kind of session.')
  if (mode !== 'sample' && agreed !== true) return refuse(400, 'agreement', "Agree to Sign-Speak's terms first.")
  const { minutes, slr } = SESSIONS[mode as Mode]
  const visitor = request.headers.get('CF-Connecting-IP') ?? 'local'
  const meter = env.METER.get(env.METER.idFromName('all'))
  const left = await meter.take(visitor, minutes, Number(env.MINUTES_PER_DAY))
  if (!left.ok)
    return refuse(
      429,
      left.reason ?? 'day',
      left.reason === 'visitor'
        ? 'You have used your live minutes for today.'
        : "Today's live minutes are used up. They start again at midnight UTC.",
    )
  const r = await signSpeak(
    env,
    '/realtime/client_secrets',
    {
      expires_after_seconds: 120,
      session: signedBack === true ? { modalities: ['slr', 'asr', 'slg'], slr, slg: AVATAR } : { modalities: ['slr', 'asr'], slr },
    },
    { 'Sign-Speak-Beta': 'slr-continuous, sign-activity-detection' },
  )
  if (!r.ok) {
    console.error('client_secrets', r.status, (await r.text()).slice(0, 300))
    return refuse(502, 'sign_speak', 'Sign-Speak did not open a session. Try again in a moment.')
  }
  const { client_secret, ice_servers } = (await r.json()) as { client_secret: { value: string }; ice_servers: unknown }
  return json({ secret: client_secret.value, iceServers: ice_servers, seconds: minutes * 60, ticket: left.ticket })
}

async function endSession(request: Request, env: Env): Promise<Response> {
  const { ticket } = await body(request)
  if (typeof ticket === 'string' && ticket.length <= 40) await env.METER.get(env.METER.idFromName('all')).finish(ticket)
  return json({ ok: true })
}

/** Asks the language model which heard lines belong to a signed line, and what changed. The browser checks its answer. */
async function readMeaning(request: Request, env: Env): Promise<Response> {
  if (!env.MODEL_API_KEY) return refuse(503, 'no_model', 'No model is set up. The fixed rules still run.')
  const { signed, heard } = await body(request)
  const lines = readLines(heard)
  if (typeof signed !== 'string' || !signed || signed.length > 600 || !lines)
    return refuse(400, 'lines', 'Send one signed line and up to 12 heard lines.')
  const payload = JSON.stringify({
    model: env.MODEL_NAME,
    temperature: 0,
    max_tokens: 400,
    enable_thinking: false,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: question(signed, lines) },
    ],
  })
  const ask = async (signal: AbortSignal): Promise<Answer> => {
    const r = await fetch(`${env.MODEL_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.MODEL_API_KEY}`, 'Content-Type': 'application/json' },
      body: payload,
      signal,
    })
    if (!r.ok) throw new Error(`model ${r.status}`)
    const reply = (await r.json()) as { choices?: { message?: { content?: string } }[] }
    const answer = parseAnswer(reply.choices?.[0]?.message?.content ?? '', lines)
    if (!answer) throw new Error('model: not the agreed shape')
    return answer
  }
  return json(await hedge(ask, [1200, 2800], 8000))
}

function readLines(heard: unknown): Voiced[] | null {
  if (!Array.isArray(heard) || heard.length > 12) return null
  const lines: Voiced[] = []
  for (const h of heard as Record<string, unknown>[]) {
    if (typeof h?.id !== 'string' || typeof h.text !== 'string' || h.id.length > 80 || h.text.length > 600) return null
    lines.push({ id: h.id, text: h.text, start: 0, end: 0 })
  }
  return lines
}

/** Says one short line aloud, for trying the app without an interpreter. */
async function speak(request: Request, env: Env): Promise<Response> {
  if (!env.SIGN_SPEAK_API_KEY) return refuse(503, 'no_key', 'The voice needs a Sign-Speak key on the server.')
  const { text } = await body(request)
  if (typeof text !== 'string' || !text.trim() || text.length > 300) return refuse(400, 'text', 'Send up to 300 characters.')
  const r = await signSpeak(env, '/audio/speech', { input: text, voice: 'default-female' })
  if (!r.ok) return refuse(502, 'sign_speak', 'The voice did not answer.')
  return new Response(r.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } })
}

/** Passes the signer's own wording to Sign-Speak as feedback on the segment it misread. */
async function reportMisreading(request: Request, env: Env): Promise<Response> {
  if (!env.SIGN_SPEAK_API_KEY) return refuse(503, 'no_key', 'Feedback needs a Sign-Speak key on the server.')
  const { segment, correction } = await body(request)
  if (typeof segment !== 'string' || !/^seg_[A-Za-z0-9]{1,80}$/.test(segment)) return refuse(400, 'segment', 'Unknown line.')
  if (typeof correction !== 'string' || !correction.trim() || correction.length > 300)
    return refuse(400, 'correction', 'Write up to 300 characters.')
  const r = await signSpeak(env, '/feedback', { segment_id: segment, rating: 'bad', correction: correction.trim() })
  return r.ok ? json({ ok: true }) : refuse(502, 'sign_speak', 'Sign-Speak did not take the correction.')
}

function joinRoom(request: Request, url: URL, env: Env): Response | Promise<Response> {
  const code = url.pathname.slice('/api/room/'.length)
  if (!isRoomCode(code)) return refuse(400, 'room', 'That room code is not valid.')
  if (request.headers.get('Upgrade') !== 'websocket') return refuse(426, 'websocket', 'Open this address as a WebSocket.')
  return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request)
}
