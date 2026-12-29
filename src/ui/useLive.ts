import { useCallback, useEffect, useRef, useState } from 'react'
import { openCall, type Call, type Grant } from '../live/call.ts'
import { changes } from '../live/items.ts'
import { nothingYet, Reader, type Reading } from '../live/reader.ts'
import { endSession, readMeaning } from './api.ts'
import { useMeeting } from './useMeeting.ts'

export type LiveState = 'off' | 'opening' | 'waiting' | 'on' | 'ended'

const PROBLEM: Record<string, string> = {
  waiting_timeout: 'Sign-Speak is busy right now. Try again in a minute.',
  too_many_waiting: 'Many people are trying this right now. Try again in a minute.',
  connection: 'The connection to Sign-Speak was lost. Check your network and start again.',
  insufficient_credits: 'The demo has used its credit. The example still plays.',
  quota_exceeded: 'The demo has used its credit. The example still plays.',
}
export const problem = (e: unknown): string => {
  const message = e instanceof Error ? e.message : ''
  if (e instanceof DOMException && e.name === 'NotAllowedError')
    return 'The browser needs your permission to use the camera or the sound. Allow it, then start again.'
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'No camera was found on this device.'
  return PROBLEM[message] ?? (message.includes(' ') ? message : 'Sign-Speak did not open the session. Try again in a moment.')
}

/** One live session: the call, the reader that puts signing and speech on one clock, and the engine that compares them. */
export function useLive() {
  const call = useRef<Call | null>(null)
  const reader = useRef(new Reader())
  const [reading, setReading] = useState<Reading>(nothingYet)
  const [state, setState] = useState<LiveState>('off')
  const [error, setError] = useState<string | null>(null)
  const [avatar, setAvatar] = useState<MediaStream | null>(null)
  const [tooFew, setTooFew] = useState(false)
  const now = useCallback(() => call.current?.now() ?? 0, [])
  const { meeting, tell, reset } = useMeeting(readMeaning, now)

  const stop = useCallback(() => {
    call.current?.hangUp()
    setState((s) => (s === 'off' ? s : 'ended'))
  }, [])
  useEffect(() => {
    const leave = () => call.current?.hangUp()
    addEventListener('pagehide', leave)
    return () => {
      removeEventListener('pagehide', leave)
      leave()
    }
  }, [])

  const start = useCallback(
    async (grant: () => Promise<Grant>, picture: MediaStreamTrack, sound: MediaStreamTrack | null) => {
      setError(null)
      setTooFew(false)
      setState('opening')
      reset()
      reader.current = new Reader()
      setReading(reader.current.reading)
      try {
        const granted = await grant()
        call.current = await openCall(
          granted,
          picture,
          sound,
          (e) => {
            const before = reader.current.reading
            const after = reader.current.take(e)
            if (after === before) return
            setReading(after)
            if (e.type === 'session.waiting') setState('waiting')
            if (after.ended) {
              setState('ended')
              if (after.ended !== 'hung_up' && after.ended !== 'time') setError(problem(new Error(after.ended)))
            }
            for (const i of changes(before, after, e.t)) {
              if (i.kind === 'signed') tell({ type: 'signed', lines: [i.line] })
              if (i.kind === 'heard') tell({ type: 'heard', line: i.line })
              if (i.kind === 'hearing') tell({ type: 'speaking', now: i.text !== '' })
            }
          },
          setAvatar,
          () => endSession(granted.ticket),
          setTooFew,
        )
        setState('on')
        return call.current
      } catch (e) {
        setState('off')
        setError(problem(e))
        return null
      }
    },
    [reset, tell],
  )
  return { state, error, reading, meeting, tell, avatar, tooFew, now, start, stop, call }
}
