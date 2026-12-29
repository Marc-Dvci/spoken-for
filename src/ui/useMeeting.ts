import { useCallback, useEffect, useRef, useState } from 'react'
import type { Answer } from '../core/prompt.ts'
import { expire, questions, start, step, type Event, type Meeting, type Question } from '../core/session.ts'

export type AskModel = (q: Question) => Promise<Answer | null>

/** Runs the meeting engine: feeds it, sends its questions to the model once each, and gives up on lines whose time has passed. */
export function useMeeting(ask: AskModel, now: () => number) {
  const [meeting, setMeeting] = useState<Meeting>(start)
  const latest = useRef(meeting)
  const asked = useRef(new Set<string>())
  const reading = useRef(new Map<string, number>())
  const generation = useRef(0)

  const put = useCallback((next: Meeting) => {
    if (next === latest.current) return
    latest.current = next
    setMeeting(next)
  }, [])

  const tell = useCallback(
    (e: Event) => {
      const pump = () => {
        for (const q of questions(latest.current, asked.current)) {
          asked.current.add(`${q.id}:${q.key}`)
          reading.current.set(q.id, (reading.current.get(q.id) ?? 0) + 1)
          const run = generation.current
          void ask(q)
            .catch(() => null)
            .then((answer) => {
              if (run !== generation.current) return
              const left = (reading.current.get(q.id) ?? 1) - 1
              if (left) reading.current.set(q.id, left)
              else reading.current.delete(q.id)
              put(step(latest.current, { type: 'answer', id: q.id, key: q.key, answer }))
              pump()
            })
        }
      }
      // A line in new words is a new question, about the same heard lines.
      if (e.type === 'correct') for (const k of [...asked.current]) if (k.startsWith(`${e.id}:`)) asked.current.delete(k)
      put(step(latest.current, e))
      pump()
    },
    [ask, put],
  )

  const reset = useCallback(() => {
    generation.current++
    asked.current.clear()
    reading.current.clear()
    put(start())
  }, [put])

  useEffect(() => {
    const timer = setInterval(() => put(expire(latest.current, now(), new Set(reading.current.keys()))), 250)
    return () => clearInterval(timer)
  }, [now, put])

  return { meeting, tell, reset }
}
