import type { Finding } from './types.ts'
import { plain } from './words.ts'

/** The sentence at the top of a line that needs checking, addressed to the signer. */
export function headline(findings: Finding[]): string {
  const f = findings[0]
  if (!f) return 'The room heard this as you signed it.'
  switch (f.kind) {
    case 'number':
      return `You signed ${f.signedWords}. The room heard ${f.voicedWords}.`
    case 'negation':
      return 'The room heard the opposite.'
    case 'hedge':
      return `“${f.voicedWords}” was added.`
    case 'smaller':
      return `The room heard a smaller part: “${f.voicedWords}”.`
    case 'missing':
      return 'The room has not heard this.'
  }
}

/** What the interpreter is asked to say. It names the change and leaves the wording to them. */
export function request(signed: string, findings: Finding[]): string {
  const f = findings[0]
  if (f?.kind === 'number') return `${capital(f.signedWords)}, not ${lower(f.voicedWords)}.`
  if (f?.kind === 'missing' && f.signedWords) return capital(f.signedWords)
  return signed
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const lower = (s: string): string => (plain(s) === s.toLowerCase() && !/^[A-Z][a-z]+day|^I\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)
