import type { Item } from '../core/timeline.ts'
import type { Stamped } from './events.ts'
import { Reader, type Reading } from './reader.ts'

/** The items that separate one reading from the next. */
export function changes(before: Reading, after: Reading, t: number): Item[] {
  const out: Item[] = []
  const had = new Set(before.signed.map((s) => s.id))
  for (const line of after.signed) if (!had.has(line.id)) out.push({ t, kind: 'signed', line })
  if (after.heard !== before.heard) out.push({ t, kind: 'heard', line: after.heard.at(-1)! })
  if (after.hearing !== before.hearing) out.push({ t, kind: 'hearing', text: after.hearing })
  if (after.signingSince !== before.signingSince) out.push({ t, kind: 'signing', since: after.signingSince })
  return out
}

/** Reads a whole recorded call at once. */
export function readAll(events: Stamped[]): Item[] {
  const reader = new Reader()
  const out: Item[] = []
  for (const e of events) {
    const before = reader.reading
    out.push(...changes(before, reader.take(e), e.t))
  }
  return out
}
