import type { Answer } from './prompt.ts'
import type { Question } from './session.ts'
import type { Signed, Voiced } from './types.ts'

/** One thing the page learns while a recorded session plays, at second `t`. */
export type Item =
  | { t: number; kind: 'signed'; line: Signed }
  | { t: number; kind: 'heard'; line: Voiced }
  | { t: number; kind: 'hearing'; text: string }
  | { t: number; kind: 'signing'; since: number | null }

export type Correction = { sound: string; seconds: number; items: Item[] }
export type Scene = {
  seconds: number
  items: Item[]
  /** The model's recorded answers, by question. */
  answers: Record<string, Answer>
  /** What the interpreter says when asked, by the id of the signed line. */
  corrections: Record<string, Correction>
  /** The avatar signing what the room heard, by the text heard. */
  signedBack: Record<string, string>
}

export const questionKey = (q: Pick<Question, 'signed' | 'heard'>): string => `${q.signed} <- ${q.heard.map((h) => h.text).join(' | ')}`

/** Moves an item by some seconds: its own time, and the times of the line it carries. */
export function shift(item: Item, move: (t: number) => number): Item {
  if (item.kind === 'signed' || item.kind === 'heard') {
    const by = move(item.line.start) - item.line.start
    return { ...item, t: move(item.t), line: { ...item.line, start: item.line.start + by, end: item.line.end + by } } as Item
  }
  if (item.kind === 'signing') return { ...item, t: move(item.t), since: item.since === null ? null : move(item.since) }
  return { ...item, t: move(item.t) }
}

/** The first moment from `t` on when nobody is signing or speaking in the scene. */
export function quietFrom(items: Item[], t: number): number {
  const busy = items
    .flatMap((i) => (i.kind === 'signed' || i.kind === 'heard' ? [[i.line.start - 0.9, i.line.end + 0.4] as const] : []))
    .sort((a, b) => a[0] - b[0])
  let at = t
  for (const [from, to] of busy) if (at >= from && at < to) at = to
  return at
}
