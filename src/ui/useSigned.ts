import { useCallback, useRef, useState } from 'react'
import { signedClip } from './api.ts'
import type { Finding } from '../core/types.ts'
import type { ClipOf } from './Clip.tsx'

/** A dialog clip, and a way to have the avatar sign what the room heard. A line that was signed once opens at once the next time. */
export function useSigned() {
  const [clip, setClip] = useState<ClipOf | null>(null)
  const made = useRef(new Map<string, string>())
  const sign = useCallback((signed: string, text: string, findings: Finding[]) => {
    const waiting: ClipOf = { title: 'What the room heard, signed', signed, heard: text, findings, src: made.current.get(text) ?? null }
    setClip(waiting)
    if (waiting.src) return
    signedClip(text)
      .then((src) => {
        made.current.set(text, src)
        setClip((now) => (now === waiting ? { ...waiting, src } : now))
      })
      .catch((e: Error) => setClip((now) => (now === waiting ? { ...waiting, problem: e.message } : now)))
  }, [])
  return { clip, setClip, sign }
}
