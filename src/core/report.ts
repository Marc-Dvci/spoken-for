import { headline } from './ask.ts'
import { heardFor, type Meeting } from './session.ts'

/** The meeting as plain text, for the signer and the interpreter to go over together. */
export function report(m: Meeting, name: string, date: Date): string {
  const lines = m.lines.map((l) => {
    const heard = heardFor(m, l) || 'nothing'
    const result =
      l.status === 'fixed'
        ? 'Said again, heard as signed.'
        : l.status === 'fine'
          ? 'The signer let this one go.'
          : l.findings.length
            ? headline(l.findings)
            : l.status === 'waiting'
              ? 'Not matched yet.'
              : 'Heard as signed.'
    return `${clock(l.signed.start)}  Signed: ${l.signed.text}\n       Heard:  ${heard}\n       ${result}`
  })
  return [`Spoken For, ${date.toISOString().slice(0, 10)}`, `What the room heard for ${name || 'the signer'}`, '', ...lines, ''].join('\n')
}

const clock = (s: number): string => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`
