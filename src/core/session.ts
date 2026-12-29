import type { Answer } from './prompt.ts'
import type { Finding, Signed, Voiced } from './types.ts'
import { judge } from './verdict.ts'
import { overlap } from './words.ts'

/**
 * Follows a meeting and decides, for every signed line, whether the room heard it.
 *
 * It holds no clock and calls nothing: the page feeds it events with their time, and it returns the questions to ask the model.
 */

/** Seconds an interpreter may need, after the hands stop, before a line counts as not said. */
export const LONGEST_LAG = 9
/** Seconds more it may take when somebody is speaking: that could be the interpreter, saying it. */
export const LONGEST_SENTENCE = 15
/** An interpreter can start speaking a little before IRIS 5 dates the start of the signing. */
export const EARLIEST = 1

export type Status =
  /** Signed, and nothing in the room matches it yet. */
  | 'waiting'
  /** The room heard it as it was signed. */
  | 'same'
  /** The room heard it, and something in it is worth checking. */
  | 'check'
  /** The time for it passed and nobody said it. */
  | 'unsaid'
  /** The signer asked for it, and the room has now heard it right. */
  | 'fixed'
  /** The signer looked at the difference and let it go. */
  | 'fine'

export type Line = { signed: Signed; status: Status; voiced: string[]; findings: Finding[]; asked: boolean; fixedBy: string[] }
export type Meeting = { lines: Line[]; heard: Voiced[]; speaking: boolean }

export type Event =
  | { type: 'signed'; lines: Signed[] }
  | { type: 'heard'; line: Voiced }
  | { type: 'speaking'; now: boolean }
  | { type: 'answer'; id: string; key: string; answer: Answer | null }
  | { type: 'ask'; id: string }
  | { type: 'dismiss'; id: string }
  /** IRIS 5 misread the line and the signer wrote what they signed. */
  | { type: 'correct'; id: string; text: string }

/** A question for the model: which of these heard lines say this signed line, and what changed? */
export type Question = { id: string; key: string; signed: string; heard: Voiced[] }

export const start = (): Meeting => ({ lines: [], heard: [], speaking: false })

const spoken = (m: Meeting, ids: string[]): string =>
  m.heard
    .filter((v) => ids.includes(v.id))
    .map((v) => v.text)
    .join(' ')

/** What the room heard for a line, put together from the heard lines. */
export const heardFor = (m: Meeting, line: Line): string => spoken(m, line.status === 'fixed' ? line.fixedBy : line.voiced)

export function step(m: Meeting, e: Event): Meeting {
  switch (e.type) {
    case 'signed': {
      const known = new Map(m.lines.map((l) => [l.signed.id, l]))
      const lines = e.lines.map(
        (s) => known.get(s.id) ?? { signed: s, status: 'waiting' as const, voiced: [], findings: [], asked: false, fixedBy: [] },
      )
      // Lines from an earlier stretch of signing stay, in order.
      const kept = m.lines.filter((l) => !e.lines.some((s) => s.id === l.signed.id))
      return { ...m, lines: [...kept, ...lines].sort((a, b) => a.signed.start - b.signed.start) }
    }
    case 'heard':
      return { ...m, heard: [...m.heard.filter((v) => v.id !== e.line.id), e.line].sort((a, b) => a.start - b.start) }
    case 'speaking':
      return m.speaking === e.now ? m : { ...m, speaking: e.now }
    case 'ask':
      return change(m, e.id, (l) => ({ ...l, asked: true }))
    case 'correct':
      return change(m, e.id, (l) => {
        const signed = { ...l.signed, text: e.text }
        // Nothing in the room matched the misread words, so the heard lines are read again with the right ones.
        if (!l.voiced.length) return { ...l, signed, status: 'waiting', findings: [] }
        const findings = judge(e.text, spoken(m, l.voiced), null)
        return { ...l, signed, findings, status: findings.length ? 'check' : 'same' }
      })
    case 'dismiss':
      return change(m, e.id, (l) => ({ ...l, status: 'fine', findings: [] }))
    case 'answer':
      return change(m, e.id, (l) => settle(m, l, e))
  }
}

const change = (m: Meeting, id: string, f: (l: Line) => Line): Meeting => ({
  ...m,
  lines: m.lines.map((l) => (l.signed.id === id ? f(l) : l)),
})

function settle(m: Meeting, line: Line, e: Extract<Event, { type: 'answer' }>): Line {
  // An answer that was still on its way does not open a closed line again.
  if (line.status === 'fixed' || line.status === 'fine') return line
  const candidates = m.heard.filter((v) => e.key.split('|').includes(v.id))
  const voiced = e.answer ? e.answer.voiced : byWords(line.signed.text, candidates)
  if (!voiced.length) return line
  const findings = judge(line.signed.text, spoken(m, voiced), e.answer ? e.answer.differences : null)
  if (line.status === 'check' || line.status === 'unsaid') {
    // Said again after the signer asked: it is fixed once nothing is left to check.
    return findings.length ? line : { ...line, status: 'fixed', fixedBy: voiced }
  }
  return { ...line, voiced, findings, status: findings.length ? 'check' : 'same' }
}

/** Without a model, a heard line belongs to a signed line when they share enough words. */
const byWords = (signed: string, heard: Voiced[]): string[] => heard.filter((v) => overlap(signed, v.text) >= 0.5).map((v) => v.id)

/** The heard lines that could be this signed line. A line already matched to an earlier one is left out. */
function candidates(m: Meeting, line: Line): Voiced[] {
  const taken = new Set(m.lines.filter((l) => l !== line).flatMap((l) => [...l.voiced, ...l.fixedBy]))
  if (line.status === 'check' || line.status === 'unsaid') {
    const last = Math.max(
      line.signed.end + (line.status === 'unsaid' ? LONGEST_LAG : 0),
      ...m.heard.filter((v) => line.voiced.includes(v.id)).map((v) => v.end),
    )
    return m.heard.filter((v) => v.start >= last && !taken.has(v.id))
  }
  const next = m.lines[m.lines.indexOf(line) + 1]
  const until = line.signed.end + LONGEST_LAG
  return m.heard.filter(
    (v) =>
      v.start >= line.signed.start - EARLIEST &&
      v.start <= until &&
      !taken.has(v.id) &&
      (!next || v.start <= next.signed.end + LONGEST_LAG),
  )
}

/** The questions to ask now. `asked` remembers the ones already sent, so each is asked once. */
export function questions(m: Meeting, asked: ReadonlySet<string>): Question[] {
  const out: Question[] = []
  for (const line of m.lines) {
    const open = line.status === 'waiting' || ((line.status === 'check' || line.status === 'unsaid') && line.asked)
    if (!open) continue
    const heard = candidates(m, line).slice(-6)
    if (!heard.length) continue
    const key = heard.map((v) => v.id).join('|')
    if (!asked.has(`${line.signed.id}:${key}`)) out.push({ id: line.signed.id, key, signed: line.signed.text, heard })
  }
  return out
}

/** Marks the lines whose time has passed. A line gets longer while somebody is speaking, and is never given up while the model is reading. */
export function expire(m: Meeting, now: number, reading: ReadonlySet<string>): Meeting {
  const lag = LONGEST_LAG + (m.speaking ? LONGEST_SENTENCE : 0)
  let changed = false
  const lines = m.lines.map((l) => {
    if (l.status !== 'waiting' || now < l.signed.end + lag || reading.has(l.signed.id)) return l
    changed = true
    return { ...l, status: 'unsaid' as const, findings: [{ kind: 'missing' as const, signedWords: l.signed.text, voicedWords: '' }] }
  })
  return changed ? { ...m, lines } : m
}
