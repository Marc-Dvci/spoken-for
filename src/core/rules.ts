import type { Finding } from './types.ts'
import { hedges, negations, otherSubject, overlap, ownWork, quantities, reduced, sameQuantity, saysI } from './words.ts'

/**
 * The differences plain code can see between a signed line and what the room heard.
 *
 * Every rule needs the detail to be in the signed line first. IRIS 5 sometimes leaves a detail out, and a detail that is only in the
 * voice must not count against the interpreter.
 */
export function compare(signed: string, voiced: string): Finding[] {
  return [...changedQuantities(signed, voiced), ...addedHedges(signed, voiced), ...smallerRole(signed, voiced)]
}

function changedQuantities(signed: string, voiced: string): Finding[] {
  const a = quantities(signed)
  const b = quantities(voiced)
  const lost = a.filter((x) => !b.some((y) => sameQuantity(x, y)))
  const extra = b.filter((y) => !a.some((x) => sameQuantity(x, y)))
  const out: Finding[] = []
  for (const x of lost) {
    const at = extra.findIndex((y) => y.group === x.group)
    if (at < 0) continue
    out.push({ kind: 'number', signedWords: x.text, voicedWords: extra.splice(at, 1)[0]!.text })
  }
  return out
}

function addedHedges(signed: string, voiced: string): Finding[] {
  if (hedges(signed).length) return []
  const first = hedges(voiced)[0]
  return first ? [{ kind: 'hedge', signedWords: '', voicedWords: first.text }] : []
}

function smallerRole(signed: string, voiced: string): Finding[] {
  const own = ownWork(signed)
  if (!own || reduced(signed).length) return []
  const less = reduced(voiced)[0]
  if (less) return [{ kind: 'smaller', signedWords: own.text, voicedWords: less.text }]
  const other = otherSubject(voiced)
  if (other && !saysI(voiced) && !otherSubject(signed)) return [{ kind: 'smaller', signedWords: own.text, voicedWords: other.text }]
  return []
}

/** A sentence that lost or gained a "not" while saying nearly the same words. Used when no model is there to read the meaning. */
export function flipped(signed: string, voiced: string): Finding | null {
  const a = negations(signed)
  const b = negations(voiced)
  if (a.length % 2 === b.length % 2 || overlap(signed, voiced) < 0.6) return null
  return { kind: 'negation', signedWords: a[0]?.text ?? '', voicedWords: b[0]?.text ?? '' }
}
