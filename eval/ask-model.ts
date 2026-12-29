/**
 * Asks the model about every item once and keeps its answers in eval/recorded/answers.json.
 *
 *   MODEL_URL=... MODEL_NAME=... MODEL_API_KEY=... node eval/ask-model.ts [tuning|held-out]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseAnswer, question, SYSTEM, type Answer } from '../src/core/prompt.ts'
import { items } from './set.ts'

const file = join(import.meta.dirname, 'recorded', 'answers.json')
const kept: Record<string, Answer | null> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const todo = items().filter((i) => !process.argv[2] || i.set === process.argv[2])
const times: number[] = []
let next = 0
await Promise.all(
  Array.from({ length: 12 }, async () => {
    while (next < todo.length) {
      const item = todo[next++]!
      const heard = [{ id: 'v1', text: item.voiced, start: 0, end: 0 }]
      const from = performance.now()
      const r = await fetch(`${process.env.MODEL_URL}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.MODEL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.MODEL_NAME,
          temperature: 0,
          max_tokens: 400,
          enable_thinking: false,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: question(item.signed, heard) },
          ],
        }),
      })
      times.push(performance.now() - from)
      const j = (await r.json()) as { choices?: { message: { content: string } }[] }
      kept[item.id] = parseAnswer(j.choices?.[0]?.message.content ?? '', heard)
    }
  }),
)
writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(kept).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n')
times.sort((a, b) => a - b)
console.log(
  `${todo.length} asked, median ${Math.round(times[times.length >> 1]!)} ms, 95% under ${Math.round(times[Math.floor(times.length * 0.95)]!)} ms, no answer: ${todo.filter((i) => !kept[i.id]).length}`,
)
