import type { ReactNode } from 'react'
import type { Finding } from '../core/types.ts'

/** A line with the words worth checking marked in it. */
export function Marked({ text, findings, side }: { text: string; findings: Finding[]; side: 'signedWords' | 'voicedWords' }) {
  const spans = findings
    .map((f) => f[side])
    .filter(Boolean)
    .map((w) => ({ at: text.toLowerCase().indexOf(w.toLowerCase()), length: w.length }))
    .filter((s) => s.at >= 0)
    .sort((a, b) => a.at - b.at)
  const out: ReactNode[] = []
  let from = 0
  for (const s of spans) {
    if (s.at < from) continue
    out.push(text.slice(from, s.at), <mark key={s.at}>{text.slice(s.at, s.at + s.length)}</mark>)
    from = s.at + s.length
  }
  out.push(text.slice(from))
  return <>{out}</>
}
