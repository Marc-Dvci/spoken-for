import type { Voiced } from './types.ts'
import type { Proposal } from './verdict.ts'

export const SYSTEM = `A Deaf person signs in a meeting and an interpreter says it aloud in English. You get one signed line, read by a machine, and the lines heard in the room around that moment. Some of the heard lines are the interpreter speaking for the signer. Others are other people talking.

Return JSON only: {"voiced": [ids], "differences": [{"kind": "...", "signed_words": "...", "voiced_words": "..."}]}

"voiced": the ids of the heard lines that say the signed line, in order. A free paraphrase counts, and so does one that gets a detail wrong. A reply, a question to the signer or an unrelated remark does not. Use [] when nobody said it.

"differences": only what would change how the listener understands the signer. Kinds:
- "negation": the voiced line says the opposite of the signed line.
- "smaller": the signer did, led or decided something, and the voiced line gives them a smaller part in it or gives it to somebody else.
- "missing": a sentence or a clause of the signed line that carries its own information was not said at all.
Copy signed_words from the signed line and voiced_words from the heard lines, exactly as written, 1 to 8 words. For "missing", leave voiced_words empty.

A good interpreter uses other words. "I'd rather stay" for "I don't want to move", "ran" for "led", a different word order or a different tense are not differences. Ignore numbers, dates, days and softening words such as "maybe": they are checked elsewhere. The machine may misread a small word such as "the", "a", "is" or a tense, so ignore those too. When in doubt, return an empty list.`

export const question = (signed: string, voiced: Voiced[]): string =>
  JSON.stringify({ signed, heard: voiced.map((v) => ({ id: v.id, text: v.text })) })

export type Answer = { voiced: string[]; differences: Proposal[] }

/** Reads the model's reply. Anything that is not the agreed shape counts as no answer. */
export function parseAnswer(reply: string, voiced: Voiced[]): Answer | null {
  const from = reply.indexOf('{')
  const to = reply.lastIndexOf('}')
  if (from < 0 || to < from) return null
  let raw: unknown
  try {
    raw = JSON.parse(reply.slice(from, to + 1))
  } catch {
    return null
  }
  const r = raw as { voiced?: unknown; differences?: unknown }
  if (!Array.isArray(r.voiced) || !Array.isArray(r.differences)) return null
  const known = new Set(voiced.map((v) => v.id))
  return {
    voiced: r.voiced.filter((id): id is string => typeof id === 'string' && known.has(id)),
    differences: r.differences.filter(
      (d): d is Proposal => typeof d === 'object' && d !== null && typeof (d as Proposal).kind === 'string',
    ),
  }
}
