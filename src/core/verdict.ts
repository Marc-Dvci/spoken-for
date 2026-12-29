import { compare, flipped } from './rules.ts'
import { KINDS, type Finding, type Kind } from './types.ts'
import { likeness, negations, overlap, plain, reduced, saysI } from './words.ts'

/** What a language model proposes for one signed line. Nothing in it is trusted until `accept` has checked it. */
export type Proposal = { kind: string; signed_words?: string; voiced_words?: string }

const squash = (s: string): string =>
  plain(s)
    .replace(/[^a-z0-9$%:' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const quoted = (words: string | undefined, text: string): boolean => {
  const w = squash(words ?? '')
  return w.length > 0 && ` ${squash(text)} `.includes(` ${w} `)
}

/**
 * Keeps a proposal only when the lines themselves bear it out: the words it quotes must be there, and each kind has its own test.
 */
export function accept(p: Proposal, signed: string, voiced: string): Finding | null {
  if (!KINDS.includes(p.kind as Kind)) return null
  const kind = p.kind as Kind
  const signedWords = quoted(p.signed_words, signed) ? p.signed_words!.trim() : ''
  const voicedWords = quoted(p.voiced_words, voiced) ? p.voiced_words!.trim() : ''
  switch (kind) {
    // Plain code reads these better than a model does, so the model gets no say.
    case 'number':
    case 'hedge':
      return null
    case 'negation':
      return signedWords && voicedWords && negations(signed).length !== negations(voiced).length ? { kind, signedWords, voicedWords } : null
    case 'smaller':
      return signedWords && voicedWords && isSmaller(signedWords, voicedWords) ? { kind, signedWords, voicedWords } : null
    case 'missing':
      return signedWords.split(/\s+/).length >= 2 && overlap(signedWords, voiced) < 0.5 ? { kind, signedWords, voicedWords: '' } : null
  }
}

/** The same work with a lesser part in it, or done by somebody else. Any other change of wording is not a smaller role. */
function isSmaller(signed: string, voiced: string): boolean {
  if (reduced(voiced).length) return reduced(signed).length === 0
  return saysI(signed) && !saysI(voiced) && overlap(signed, voiced) >= 0.4
}

/** Merges the fixed rules with the model's checked proposals. With no model, a simpler rule looks for a lost "not". */
export function judge(signed: string, voiced: string, proposals: Proposal[] | null): Finding[] {
  const found = compare(signed, voiced)
  const has = (k: Kind) => found.some((f) => f.kind === k)
  if (proposals === null) {
    const f = flipped(signed, voiced)
    if (f) found.push(f)
    return found
  }
  for (const p of proposals) {
    const f = accept(p, signed, voiced)
    if (f && !has(f.kind)) found.push(f)
  }
  return found
}

/** The verdict when there is one voice and one line, so nothing needs pairing. With too few words in common, the line was not said. */
export function judgeOne(signed: string, heard: string): Finding[] {
  const findings = judge(signed, heard, null)
  if (findings.length || likeness(signed, heard) >= 0.5) return findings
  return [{ kind: 'missing', signedWords: signed, voicedWords: '' }]
}
