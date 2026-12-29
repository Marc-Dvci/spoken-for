import type { Segment } from './events.ts'

export type Sentence = { start: number; end: number; text: string; segment: string }

/** A full stop after a title, as in "Dr. Patel", ends nothing. */
const ENDS = /(?<!\b(?:Mr|Mrs|Ms|Dr|St|Prof))[.!?]["”’']?(?=\s+["“‘']?[A-Z0-9$]|\s*$)/g

/**
 * Puts locked segments back together as sentences.
 *
 * IRIS 5 locks signing phrase by phrase, so a segment can stop in the middle of a sentence or hold two of them. A sentence is dated by
 * its share of the segments it runs through. An unfinished one is held back until its end arrives, or until `flush`.
 */
export function sentences(segments: Segment[], flush: boolean): Sentence[] {
  const out: Sentence[] = []
  let open: Sentence | null = null
  for (const s of segments) {
    const text = s.text.trim()
    if (!text) continue
    // A capital letter after an unfinished piece means the piece was a sentence of its own.
    if (open && /^["“‘']?[A-Z]/.test(text)) {
      out.push(open)
      open = null
    }
    const time = (at: number) => s.start + ((s.end - s.start) * at) / text.length
    let from = 0
    for (const m of text.matchAll(ENDS)) {
      const to = m.index + m[0].length
      const piece: Sentence = { start: time(from), end: time(to), text: text.slice(from, to).trim(), segment: s.id }
      out.push(open ? join(open, piece) : piece)
      open = null
      from = to
    }
    const rest = text.slice(from).trim()
    if (rest) {
      const piece: Sentence = { start: time(from), end: s.end, text: rest, segment: s.id }
      open = open ? join(open, piece) : piece
    }
  }
  if (open && flush) out.push(open)
  return out
}

const join = (a: Sentence, b: Sentence): Sentence => ({ ...a, end: b.end, text: `${a.text} ${b.text}` })
