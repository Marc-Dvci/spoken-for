/**
 * Sends the evaluation set through the real API once and keeps what came back in eval/recorded/readings.json:
 * each sentence is signed by Sign-Speak's avatar and read by IRIS 5 Gaze, and each spoken version is said aloud and heard by its speech recognition.
 *
 *   SIGN_SPEAK_API_KEY=... node eval/record.ts        (costs about $4; a second run only fills gaps)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Case = { id: string; signed: string; faithful: string[]; altered: { kind: string; text: string }[] }
type Job = {
  id: string
  status: string
  text?: string
  confidence?: number
  output?: { url?: string; download_url?: string }
  error?: unknown
}
const API = 'https://api.sign-speak.com/v1'
const key = process.env.SIGN_SPEAK_API_KEY
if (!key) throw new Error('Set SIGN_SPEAK_API_KEY.')
const here = import.meta.dirname
const clips = process.env.CLIPS_DIR ?? join(here, 'clips')
const file = join(here, 'recorded', 'readings.json')
mkdirSync(clips, { recursive: true })
mkdirSync(join(here, 'recorded'), { recursive: true })
const cases = JSON.parse(readFileSync(join(here, 'cases.json'), 'utf8')) as Case[]
const kept: Record<string, { text: string; confidence?: number }> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function call(path: string, body?: unknown): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(API + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null)
    if (r?.ok) return r
    if (i === 6 || (r && r.status < 500 && r.status !== 429)) throw new Error(`${path}: ${r?.status} ${await r?.text()}`)
    await wait(1000 * 2 ** i)
  }
}
async function job(path: string, body: unknown): Promise<Job> {
  let j = (await (await call(path, body)).json()) as Job
  while (j.status === 'queued' || j.status === 'in_progress') {
    await wait(2000)
    j = (await (await call(`${path}/${j.id}`)).json()) as Job
  }
  if (j.status !== 'completed') throw new Error(`${path}: ${JSON.stringify(j.error)}`)
  return j
}

async function sign(c: Case): Promise<void> {
  if (kept[`${c.id}/signed`]) return
  const path = join(clips, `${c.id}.mp4`)
  if (!existsSync(path)) {
    const made = await job('/sign/generations', { model: 'slg.3.md', avatar: 'v2-subject-2', input: { text: c.signed } })
    writeFileSync(path, Buffer.from(await (await fetch((made.output!.download_url ?? made.output!.url)!)).arrayBuffer()))
  }
  const read = await job('/sign/translations', {
    model: 'iris.5.gaze',
    input: { data: readFileSync(path).toString('base64'), mime_type: 'video/mp4' },
  })
  kept[`${c.id}/signed`] = { text: read.text ?? '', confidence: read.confidence }
}
async function say(id: string, text: string): Promise<void> {
  if (kept[id]) return
  const sound = Buffer.from(await (await call('/audio/speech', { input: text, voice: 'default-female' })).arrayBuffer())
  const heard = await job('/audio/transcriptions', { model: 'asr.1', input: { data: sound.toString('base64'), mime_type: 'audio/mpeg' } })
  kept[id] = { text: heard.text ?? '' }
}

const work = [
  ...cases.map((c) => () => sign(c)),
  ...cases.flatMap((c) => [
    ...c.faithful.map((t, i) => () => say(`${c.id}/faithful/${i}`, t)),
    ...c.altered.map((a, i) => () => say(`${c.id}/altered/${i}`, a.text)),
  ]),
]
const save = () =>
  writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(kept).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n')
let next = 0
let failed = 0
const timer = setInterval(save, 5000)
await Promise.all(
  Array.from({ length: 10 }, async () => {
    while (next < work.length) await work[next++]!().catch((e: Error) => (failed++, console.error(e.message.slice(0, 200))))
  }),
)
clearInterval(timer)
save()
console.log(`${Object.keys(kept).length} readings kept, ${failed} failed`)
