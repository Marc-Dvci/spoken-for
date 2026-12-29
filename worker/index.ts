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

/** The avatar that signs a heard line. The room's words get another signer than the sample's, so nobody takes one for the other. */
const AVATAR = { model: 'slg.3.sm', avatar: 'v2-subject-3' } as const
/** What a clip and a spoken line take from the day's minutes: a few seconds of Sign-Speak's time each. */
const CLIP_MINUTES = 0.1
const VOICE_MINUTES = 0.05
/** Bytes of a voice clip: three times what the longest line takes. */
const LONGEST_SOUND = 300_000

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
        return json({ status: 'ok', live: Boolean(env.SIGN_SPEAK_API_KEY), meaning: Boolean(env.MODEL_API_KEY && env.MODEL_URL) })
      if (route === 'POST /api/session') return await openSession(request, env)
      if (route === 'POST /api/session/end') return await endSession(request, env)
      if (route === 'POST /api/meaning') return await readMeaning(request, env)
      if (route === 'POST /api/speech') return await speak(request, env)
      if (route === 'POST /api/heard') return await hear(request, env)
      if (route === 'POST /api/signed') return await signLine(request, env)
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
  const { mode, agreed } = await body(request)
  if (typeof mode !== 'string' || !Object.hasOwn(SESSIONS, mode)) return refuse(400, 'mode', 'Unknown kind of session.')
  if (mode !== 'sample' && agreed !== true) return refuse(400, 'agreement', "Agree to Sign-Speak's terms first.")
  const { minutes, slr } = SESSIONS[mode as Mode]
  const left = await take(request, env, minutes)
  if (left instanceof Response) return left
  // A session that never opens gives its minutes back: no browser holds its ticket.
  const handBack = () => env.METER.get(env.METER.idFromName('all')).finish(left.ticket)
  const r = await signSpeak(
    env,
    '/realtime/client_secrets',
    {
      expires_after_seconds: 120,
      session: { modalities: ['slr', 'asr'], slr },
    },
    { 'Sign-Speak-Beta': 'slr-continuous, sign-activity-detection' },
  ).catch(async (error: unknown) => {
    await handBack()
    throw error
  })
  if (!r.ok) {
    await handBack()
    console.error('client_secrets', r.status, (await r.text()).slice(0, 300))
    return refuse(502, 'sign_speak', 'Sign-Speak did not open a session. Try again in a moment.')
  }
  const { client_secret, ice_servers } = (await r.json()) as { client_secret: { value: string }; ice_servers: unknown }
  return json({ secret: client_secret.value, iceServers: ice_servers, seconds: minutes * 60, ticket: left.ticket })
}

/** Takes minutes from the day's allowance, or says why not. What a clip or a voice takes is `spent` at once. */
async function take(request: Request, env: Env, minutes: number, spent = false): Promise<{ ticket: string } | Response> {
  const visitor = request.headers.get('CF-Connecting-IP') ?? 'local'
  const left = await env.METER.get(env.METER.idFromName('all')).take(visitor, minutes, Number(env.MINUTES_PER_DAY), spent)
  if (left.ok) return left
  return refuse(
    429,
    left.reason ?? 'day',
    left.reason === 'visitor'
      ? 'You have used your live minutes for today.'
      : "Today's live minutes are used up. They start again at midnight UTC.",
  )
}

async function endSession(request: Request, env: Env): Promise<Response> {
  const { ticket } = await body(request)
  if (typeof ticket === 'string' && ticket.length <= 40) await env.METER.get(env.METER.idFromName('all')).finish(ticket)
  return json({ ok: true })
}

/** Asks the language model which heard lines belong to a signed line, and what changed. The browser checks its answer. */
async function readMeaning(request: Request, env: Env): Promise<Response> {
  if (!env.MODEL_API_KEY || !env.MODEL_URL) return refuse(503, 'no_model', 'No model is set up. The fixed rules still run.')
  const { signed, heard } = await body(request)
  const lines = readLines(heard)
  if (typeof signed !== 'string' || !signed || signed.length > 600 || !lines)
    return refuse(400, 'lines', 'Send one signed line and up to 12 heard lines.')
  // The model has a count of its own for the day, kept near it. Once it is used up, the page goes on with the fixed rules.
  const visitor = request.headers.get('CF-Connecting-IP') ?? 'local'
  const left = await env.METER.get(env.METER.idFromName('questions-apac'), { locationHint: 'apac' }).take(
    visitor,
    1,
    Number(env.QUESTIONS_PER_DAY),
    true,
  )
  if (!left.ok) return refuse(429, 'day', 'The model has answered enough for today. The fixed rules still run.')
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
  const left = await take(request, env, VOICE_MINUTES, true)
  if (left instanceof Response) return left
  const r = await signSpeak(env, '/audio/speech', { input: text, voice: 'default-female' })
  if (!r.ok) return refuse(502, 'sign_speak', 'The voice did not answer.')
  return new Response(r.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } })
}

type Job = { id: string; status: string; text?: string; output?: { url?: string; download_url?: string } }

/** Starts one of Sign-Speak's background jobs and waits for its end, 20 seconds at most. */
async function job(env: Env, path: string, payload: unknown): Promise<Job | null> {
  const asked = await signSpeak(env, path, payload)
  if (!asked.ok) return null
  let j = (await asked.json()) as Job
  for (let i = 0; i < 40 && (j.status === 'queued' || j.status === 'in_progress'); i++) {
    await new Promise((r) => setTimeout(r, 500))
    const r = await fetch(`${SIGN_SPEAK}${path}/${j.id}`, { headers: { Authorization: `Bearer ${env.SIGN_SPEAK_API_KEY}` } })
    if (r.ok) j = (await r.json()) as Job
  }
  return j.status === 'completed' ? j : null
}

/** Writes down a short voice clip, for browsers whose call does not carry the page's own sound. */
async function hear(request: Request, env: Env): Promise<Response> {
  if (!env.SIGN_SPEAK_API_KEY) return refuse(503, 'no_key', 'Speech recognition needs a Sign-Speak key on the server.')
  const sound = new Uint8Array(await request.arrayBuffer())
  if (!sound.length || sound.length > LONGEST_SOUND) return refuse(400, 'sound', 'Send one short voice clip.')
  const left = await take(request, env, VOICE_MINUTES, true)
  if (left instanceof Response) return left
  const data = btoa(Array.from(sound, (b) => String.fromCharCode(b)).join(''))
  const done = await job(env, '/audio/transcriptions', { model: 'asr.1', input: { data, mime_type: 'audio/mpeg' } })
  return done?.text ? json({ text: done.text }) : refuse(502, 'sign_speak', 'Speech recognition heard nothing.')
}

/** Has the avatar sign one line the room heard, and answers with the clip's address once it is ready. */
async function signLine(request: Request, env: Env): Promise<Response> {
  if (!env.SIGN_SPEAK_API_KEY) return refuse(503, 'no_key', 'The avatar needs a Sign-Speak key on the server.')
  const { text } = await body(request)
  if (typeof text !== 'string' || !text.trim() || text.length > 300) return refuse(400, 'text', 'Send up to 300 characters.')
  const left = await take(request, env, CLIP_MINUTES, true)
  if (left instanceof Response) return left
  const clip = await job(env, '/sign/generations', { ...AVATAR, input: { text: text.trim() } })
  const src = clip?.output?.url ?? clip?.output?.download_url
  return src ? json({ src }) : refuse(502, 'sign_speak', 'The avatar could not sign that one.')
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
