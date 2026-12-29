import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Answer } from '../src/core/prompt.ts'
import { judge } from '../src/core/verdict.ts'
import { overlap } from '../src/core/words.ts'

export type Case = {
  id: string
  set: 'tuning' | 'held-out'
  setting: string
  signed: string
  faithful: string[]
  altered: { kind: string; text: string }[]
}
export type Item = { id: string; set: Case['set']; kind: string | null; script: string; signed: string; voiced: string }
const read = <T>(file: string): T => JSON.parse(readFileSync(join(import.meta.dirname, file), 'utf8')) as T

/** Every spoken version, with what the API read and heard rather than what was written. */
export function items(): Item[] {
  const readings = read<Record<string, { text: string }>>('recorded/readings.json')
  return read<Case[]>('cases.json').flatMap((c) => {
    const signed = readings[`${c.id}/signed`]!.text
    const one = (id: string, kind: string | null) => ({ id, set: c.set, kind, script: c.signed, signed, voiced: readings[id]!.text })
    return [
      ...c.faithful.map((_, i) => one(`${c.id}/faithful/${i}`, null)),
      ...c.altered.map((a, i) => one(`${c.id}/altered/${i}`, a.kind)),
    ]
  })
}
export const answers = (): Record<string, Answer | null> => read('recorded/answers.json')

export type Verdict = Item & { found: string[]; paired: boolean }
/** The verdict the app reaches on an item. `withModel` false runs the fixed rules alone. */
export function verdict(item: Item, answer: Answer | null, withModel: boolean): Verdict {
  const paired = withModel && answer ? answer.voiced.length > 0 : overlap(item.signed, item.voiced) >= 0.5
  // An unpaired line shows up as "not said".
  const found = paired ? judge(item.signed, item.voiced, withModel ? (answer?.differences ?? null) : null).map((f) => f.kind) : ['missing']
  return { ...item, found, paired }
}
