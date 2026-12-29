/**
 * Builds public/example/scene.json, the session the site opens on, from the events of a real live call.
 *
 *   MODEL_API_KEY=... MODEL_URL=... MODEL_NAME=... node scripts/build-example.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { parseAnswer, question, SYSTEM, type Answer } from '../src/core/prompt.ts'
import { expire, heardFor, questions, start, step, type Question } from '../src/core/session.ts'
import { questionKey, type Correction, type Item, type Scene } from '../src/core/timeline.ts'
import type { Stamped } from '../src/live/events.ts'
import { readAll } from '../src/live/items.ts'

const raw = JSON.parse(readFileSync('eval/recorded/example-events.json', 'utf8')) as {
  scene: Stamped[]
  corrections: Stamped[]
  correctionsAt: Record<string, [number, number]>
}
const SECONDS = 48

async function ask(q: Question): Promise<Answer | null> {
  const r = await fetch(`${process.env.MODEL_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.MODEL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.MODEL_NAME,
      temperature: 0,
      enable_thinking: false,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: question(q.signed, q.heard) },
      ],
    }),
  })
  const j = (await r.json()) as { choices: { message: { content: string } }[] }
  return parseAnswer(j.choices[0]!.message.content, q.heard)
}

const items = readAll(raw.scene).filter((i) => i.t >= 0)
const answers: Record<string, Answer> = {}
const asked = new Set<string>()
let meeting = start()
const pump = async () => {
  for (const q of questions(meeting, asked)) {
    asked.add(`${q.id}:${q.key}`)
    const answer = await ask(q)
    if (answer) answers[questionKey(q)] = answer
    meeting = step(meeting, { type: 'answer', id: q.id, key: q.key, answer })
    await pump()
  }
}
for (const i of items) {
  if (i.kind === 'signed') meeting = step(meeting, { type: 'signed', lines: [i.line] })
  if (i.kind === 'heard') meeting = step(meeting, { type: 'heard', line: i.line })
  if (i.kind === 'hearing') meeting = step(meeting, { type: 'speaking', now: i.text !== '' })
  meeting = expire(meeting, i.t, new Set())
  await pump()
}
meeting = expire(meeting, SECONDS, new Set())

const said = readAll(raw.corrections)
const corrections: Record<string, Correction> = {}
for (const [n, [at, seconds]] of Object.entries(raw.correctionsAt)) {
  const mine: Item[] = said
    .filter((i) => i.t >= at && i.t < at + seconds + 2 && (i.kind === 'hearing' || i.kind === 'heard'))
    .map((i) =>
      i.kind === 'heard'
        ? { ...i, t: i.t - at, line: { ...i.line, start: i.line.start - at, end: i.line.end - at } }
        : { ...i, t: i.t - at },
    )
  corrections[meeting.lines[Number(n)]!.signed.id] = { sound: `again-${n}.mp3`, seconds, items: mine }
}

const signedBack: Record<string, string> = {}
meeting.lines.forEach((l, n) => {
  if (heardFor(meeting, l)) signedBack[heardFor(meeting, l)] = `signed-heard-${n}.mp4`
  const c = corrections[l.signed.id]
  if (c) signedBack[c.items.flatMap((i) => (i.kind === 'heard' ? [i.line.text] : [])).join(' ')] = `signed-again-${n}.mp4`
})

const scene: Scene = { seconds: SECONDS, items, answers, corrections, signedBack }
writeFileSync(
  'public/example/scene.json',
  JSON.stringify(scene, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)),
)
for (const l of meeting.lines)
  console.log(
    l.status.padEnd(7),
    l.signed.start.toFixed(1),
    l.signed.end.toFixed(1),
    l.signed.text,
    '|',
    heardFor(meeting, l),
    '|',
    JSON.stringify(l.findings),
  )
console.log(Object.keys(corrections), signedBack)
