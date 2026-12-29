import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Answer } from '../core/prompt.ts'
import type { Request } from '../core/room.ts'
import type { Question } from '../core/session.ts'
import { questionKey, quietFrom, shift, type Item, type Scene } from '../core/timeline.ts'
import { request } from '../core/ask.ts'
import { heardFor, type Line } from '../core/session.ts'
import type { Reply } from './CheckList.tsx'
import { useMeeting } from './useMeeting.ts'

/** Plays a recorded live session through the same engine and screen a real meeting uses, and lets the visitor step in. */
export function useScene(scene: Scene) {
  const picture = useRef<HTMLVideoElement>(null)
  const sound = useRef<HTMLAudioElement | null>(null)
  const fixing = useRef<HTMLAudioElement | null>(null)
  const [sounds, setSounds] = useState(false)
  const [hearing, setHearing] = useState('')
  const [signing, setSigning] = useState<number | null>(null)
  const [asks, setAsks] = useState<Request[]>([])
  const [replies, setReplies] = useState<Record<string, Reply>>({})
  const [resting, setResting] = useState(false)
  const [ended, setEnded] = useState(false)
  /** The browser refused to start the picture by itself, as phones do to save power. */
  const [blocked, setBlocked] = useState(false)

  // The scene stops while the interpreter goes back to a line, so the page keeps a clock of its own that never stops.
  const stops = useRef<{ at: number; length: number }[]>([])
  const stopped = useRef<number | null>(null)
  const next = useRef(0)
  const begun = useRef(new Set<string>())
  const alone = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  /** What a line being said again still has to do. Starting over drops it. */
  const correcting = useRef(new Set<ReturnType<typeof setTimeout>>())
  const drop = useCallback(() => {
    for (const t of [...correcting.current, ...alone.current.values()]) clearTimeout(t)
    correcting.current.clear()
    alone.current.clear()
    fixing.current?.pause()
    fixing.current = null
  }, [])

  const sceneTime = useCallback(() => picture.current?.currentTime ?? 0, [])
  const toClock = useCallback((t: number) => t + stops.current.filter((s) => s.at <= t).reduce((sum, s) => sum + s.length, 0), [])
  const now = useCallback(
    () => toClock(sceneTime()) + (stopped.current === null ? 0 : (performance.now() - stopped.current) / 1000),
    [sceneTime, toClock],
  )

  const answer = useCallback(
    async (q: Question): Promise<Answer | null> => {
      await new Promise((r) => setTimeout(r, 500))
      return scene.answers[questionKey(q)] ?? null
    },
    [scene],
  )
  const { meeting, tell, reset } = useMeeting(answer, now)

  const show = useCallback(
    (i: Item) => {
      if (i.kind === 'signed') tell({ type: 'signed', lines: [i.line] })
      if (i.kind === 'heard') tell({ type: 'heard', line: i.line })
      if (i.kind === 'signing') setSigning(i.since)
      if (i.kind === 'hearing') {
        setHearing(i.text)
        tell({ type: 'speaking', now: i.text !== '' })
      }
    },
    [tell],
  )

  useEffect(() => {
    const timer = setInterval(() => {
      if (stopped.current !== null) return
      const t = sceneTime()
      while (scene.items[next.current] && scene.items[next.current]!.t <= t) show(shift(scene.items[next.current++]!, toClock))
      if (picture.current?.ended) setEnded(true)
    }, 50)
    return () => clearInterval(timer)
  }, [scene, sceneTime, show, toClock])

  const play = useCallback(() => {
    picture.current?.play().then(
      () => setBlocked(false),
      (e: Error) => e.name === 'NotAllowedError' && setBlocked(true),
    )
    if (sound.current && picture.current) {
      sound.current.currentTime = picture.current.currentTime
      void sound.current.play().catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    const room = new Audio('/example/room.mp3')
    room.muted = true
    sound.current = room
    // `/?at=22` opens on a moment of the scene, for links that point at one.
    const at = Number(new URLSearchParams(location.search).get('at'))
    if (at > 0 && at < scene.seconds && picture.current) picture.current.currentTime = at
    play()
    return () => {
      room.pause()
      drop()
    }
  }, [drop, play, scene])
  useEffect(() => {
    for (const a of [sound.current, fixing.current]) if (a) a.muted = !sounds
  }, [sounds])

  /** The interpreter goes back to a line: the scene waits, the words are said and heard, and the scene goes on. */
  const sayAgain = useCallback(
    (id: string) => {
      const c = scene.corrections[id]
      if (!c) return
      const soon = (f: () => void, ms: number) => void correcting.current.add(setTimeout(f, ms))
      const begin = () => {
        if (stopped.current !== null) return soon(begin, 200)
        const t = sceneTime()
        const wait = picture.current?.ended ? 0 : quietFrom(scene.items, t) - t
        if (wait > 0.05) return soon(begin, wait * 1000)
        const at = now()
        picture.current?.pause()
        sound.current?.pause()
        stopped.current = performance.now()
        setResting(true)
        const voice = new Audio(`/example/${c.sound}`)
        voice.muted = !sound.current || sound.current.muted
        fixing.current = voice
        void voice.play().catch(() => undefined)
        for (const i of c.items) soon(() => show(shift(i, (x) => x + at)), i.t * 1000)
        soon(
          () => {
            stops.current.push({ at: sceneTime(), length: (performance.now() - stopped.current!) / 1000 })
            stopped.current = null
            fixing.current = null
            setResting(false)
            if (!picture.current?.ended) play()
          },
          (c.seconds + 1.6) * 1000,
        )
      }
      if (begun.current.has(id)) return
      begun.current.add(id)
      setReplies((r) => ({ ...r, [id]: 'saying' }))
      begin()
    },
    [now, play, sceneTime, scene, show],
  )

  const ask = useCallback(
    (line: Line) => {
      const id = line.signed.id
      setAsks((a) => [
        ...a,
        { type: 'ask', id, kind: line.findings[0]!.kind, say: request(line.signed.text, line.findings), heard: heardFor(meeting, line) },
      ])
      setReplies((r) => ({ ...r, [id]: 'sent' }))
      tell({ type: 'ask', id })
      // The visitor can press the interpreter's button. If they don't, the interpreter does.
      alone.current.set(
        id,
        setTimeout(() => sayAgain(id), 4500),
      )
    },
    [meeting, sayAgain, tell],
  )
  /** Later, for the interpreter: other requests go first, and this one is said a little after. */
  const later = useCallback(
    (id: string) => {
      clearTimeout(alone.current.get(id))
      alone.current.set(
        id,
        setTimeout(() => sayAgain(id), 6000),
      )
      setAsks((a) => [...a.filter((x) => x.id !== id), ...a.filter((x) => x.id === id)])
      setReplies((r) => ({ ...r, [id]: 'later' }))
    },
    [sayAgain],
  )
  const dismiss = useCallback((line: Line) => tell({ type: 'dismiss', id: line.signed.id }), [tell])

  const again = useCallback(() => {
    reset()
    next.current = 0
    begun.current.clear()
    drop()
    setResting(false)
    stops.current = []
    stopped.current = null
    setAsks([])
    setReplies({})
    setHearing('')
    setSigning(null)
    setEnded(false)
    if (picture.current) picture.current.currentTime = 0
    play()
  }, [drop, play, reset])

  const done = useMemo(() => new Set(meeting.lines.filter((l) => l.status === 'fixed').map((l) => l.signed.id)), [meeting])
  const saying = useMemo(() => new Set(Object.keys(replies).filter((id) => replies[id] === 'saying')), [replies])
  return {
    picture,
    meeting,
    hearing,
    signing,
    now,
    asks,
    replies,
    done,
    saying,
    resting,
    ended,
    blocked,
    play,
    sounds,
    setSounds,
    ask,
    dismiss,
    sayAgain,
    later,
    again,
  }
}
