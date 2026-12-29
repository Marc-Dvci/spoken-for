import { capitalless } from './wording.ts'
import type { Kind } from './types.ts'
import { hedges, negations, ownWork, quantities } from './words.ts'

/** One sentence said with one thing changed, for trying the app without an interpreter. `kind` is null when nothing was changed. */
export type Twist = { text: string; kind: Kind | null }

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const swap = (text: string, at: number, length: number, by: string): string =>
  (text.slice(0, at) + by + text.slice(at + length)).replace(/\s+/g, ' ').trim()

function changeNumber(text: string): string | null {
  const q = quantities(text)[0]
  if (!q || q.unit === '#') return null
  if (q.group === 'day') return swap(text, q.index, q.text.length, DAYS[(DAYS.findIndex((d) => d.toLowerCase() === q.value) + 2) % 7]!)
  if (q.group === 'month') return null
  const amount = Number(q.raw)
  if (!Number.isFinite(amount)) return null
  // The slips people make by ear: fourteen and forty, fifteen and fifty.
  const other =
    amount >= 13 && amount <= 19
      ? (amount - 10) * 10
      : amount >= 30 && amount <= 90 && amount % 10 === 0
        ? amount / 10 + 10
        : amount + (amount < 10 ? 2 : amount)
  const words = q.text.replace(
    /[\d.,]+|^[a-z -]+?(?=\s(?:minutes?|hours?|days?|weeks?|months?|years?|percent)\b|$)/i,
    other.toLocaleString('en-US'),
  )
  return words === q.text ? null : swap(text, q.index, q.text.length, words)
}

function dropNot(text: string): string | null {
  const n = negations(text)[0]
  if (!n) return null
  const word = n.text.toLowerCase()
  if (word === 'not' || word === 'never') return swap(text, n.index, n.text.length, '')
  const whole: Record<string, string> = {
    "don't": '',
    "doesn't": '',
    "didn't": '',
    "can't": 'can',
    cannot: 'can',
    "won't": 'will',
    "isn't": 'is',
    "aren't": 'are',
    "wasn't": 'was',
    "weren't": 'were',
  }
  return word in whole ? swap(text, n.index, n.text.length, whole[word]!) : null
}

function shrink(text: string): string | null {
  const own = ownWork(text)
  if (!own) return null
  return swap(text, own.index, own.text.length, 'I helped with').replace(/helped with (?:the|a|an) (?=\w+ing\b)/, 'helped with ')
}

const soften = (text: string): string | null => (hedges(text).length ? null : `I guess ${capitalless(text)}`)

/** Changes one thing in a sentence, in the order a listener is least likely to notice. Every so often it changes nothing. */
export function twist(text: string, random: () => number): Twist {
  if (random() < 0.2) return { text, kind: null }
  const options: [Kind, string | null][] = [
    ['number', changeNumber(text)],
    ['negation', dropNot(text)],
    ['smaller', shrink(text)],
    ['hedge', soften(text)],
  ]
  const [kind, said] = options.find(([, t]) => t !== null) ?? [null, text]
  return { text: said ?? text, kind }
}
