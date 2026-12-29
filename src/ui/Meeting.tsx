import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { renderSVG } from 'uqr'
import { request } from '../core/ask.ts'
import { report } from '../core/report.ts'
import { roomCode } from '../core/room.ts'
import { heardFor, type Line } from '../core/session.ts'
import { joinRoom, type RoomLink } from '../live/room-link.ts'
import { Agree } from './Agree.tsx'
import { openSession, reportMisreading } from './api.ts'
import { openCamera, openMicrophone, openTabSound } from './camera.ts'
import { CheckList, isOpen, REPLY, toMark, type Reply } from './CheckList.tsx'
import { Clip } from './Clip.tsx'
import { Live } from './Live.tsx'
import { Preview } from './Preview.tsx'
import { Stage } from './Stage.tsx'
import { TooFew } from './TooFew.tsx'
import { problem, useLive } from './useLive.ts'
import { useSigned } from './useSigned.ts'

/** A fair draw below `n`, at most 32: five random bits, drawn again when they are too high. */
const random = (n: number): number => {
  for (;;) {
    const bits = crypto.getRandomValues(new Uint8Array(1))[0]! & 31
    if (bits < n) return bits
  }
}

/** A real meeting: this screen for the signer, a phone for the interpreter. */
export function Meeting() {
  const live = useLive()
  const [name, setName] = useState('')
  const [from, setFrom] = useState<'room' | 'tab'>('room')
  const [agreed, setAgreed] = useState(false)
  const [camera, setCamera] = useState<MediaStream | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [replies, setReplies] = useState<Record<string, Reply>>({})
  const [there, setThere] = useState(false)
  const [copied, setCopied] = useState(false)
  const { clip, setClip, sign } = useSigned()
  const [code] = useState(() => roomCode(random))
  const link = useRef<RoomLink<'signer'> | null>(null)
  const tape = useRef<{ recorder: MediaRecorder; parts: Blob[]; zero: number } | null>(null)
  const tracks = useRef<MediaStreamTrack[]>([])

  const address = `${location.origin}/i/${code}`
  const qr = useMemo(() => renderSVG(address, { border: 1 }), [address])
  const running = live.state === 'on' || live.state === 'opening' || live.state === 'waiting'
  const { meeting, stop } = live

  useEffect(() => {
    if (!running && live.state !== 'ended') return
    const room = joinRoom(
      code,
      'signer',
      (m) => {
        if (m.type === 'here') {
          setThere(m.interpreter)
          if (m.interpreter) room.send({ type: 'hello', name: name.trim() })
        }
        if (m.type === 'saying' || m.type === 'later') setReplies((r) => ({ ...r, [m.id]: m.type as Reply }))
      },
      () => undefined,
    )
    link.current = room
    return room.close
  }, [code, name, running, live.state])

  // A line that is settled leaves the interpreter's phone; a new one to check is felt as well as seen.
  const told = useRef(new Set<string>())
  const noticed = useRef(new Set<string>())
  useEffect(() => {
    for (const l of meeting.lines) {
      if ((l.status === 'fixed' || l.status === 'fine') && !told.current.has(l.signed.id)) {
        told.current.add(l.signed.id)
        link.current?.send({ type: 'done', id: l.signed.id })
      }
      if (isOpen(l) && !noticed.current.has(l.signed.id)) {
        noticed.current.add(l.signed.id)
        navigator.vibrate?.([140, 80, 140])
        document.body.animate([{ boxShadow: 'inset 0 0 0 10px #c9281a' }, { boxShadow: 'inset 0 0 0 0 #c9281a' }], { duration: 900 })
      }
    }
  }, [meeting])

  const finish = useCallback(() => {
    stop()
    if (tape.current?.recorder.state === 'recording') tape.current.recorder.stop()
    tracks.current.splice(0).forEach((t) => t.stop())
  }, [stop])
  useEffect(() => () => tracks.current.splice(0).forEach((t) => t.stop()), [])
  // A session can end by itself. The camera and the microphone go off with it.
  useEffect(() => {
    if (live.state === 'ended') finish()
  }, [live.state, finish])

  const begin = async () => {
    setNote(null)
    setReplies({})
    try {
      const sound = from === 'tab' ? await openTabSound() : await openMicrophone()
      tracks.current.push(sound)
      const picture = await openCamera()
      tracks.current.push(...picture.getTracks())
      setCamera(picture)
      const call = await live.start(() => openSession('meeting', agreed), picture.getVideoTracks()[0]!, sound)
      if (call === undefined) return
      if (!call) return finish()
      call.send({ type: 'slr.start' })
      // The signer's own recording, for replaying a line. It stays in this tab.
      const recorder = new MediaRecorder(picture, { videoBitsPerSecond: 1_200_000 })
      const t = { recorder, parts: [] as Blob[], zero: call.now() }
      recorder.ondataavailable = (e) => t.parts.push(e.data)
      recorder.start(1000)
      tape.current = t
    } catch (e) {
      setNote(problem(e))
      finish()
    }
  }

  const ask = (line: Line) => {
    const id = line.signed.id
    link.current?.send({
      type: 'ask',
      id,
      kind: line.findings[0]!.kind,
      say: request(line.signed.text, line.findings),
      heard: heardFor(meeting, line),
    })
    setReplies((r) => ({ ...r, [id]: 'sent' }))
    live.tell({ type: 'ask', id })
  }
  const dismiss = (line: Line) => live.tell({ type: 'dismiss', id: line.signed.id })
  const correct = (line: Line, text: string) => {
    live.tell({ type: 'correct', id: line.signed.id, text })
    if (line.signed.segment) void reportMisreading(line.signed.segment, text)
  }
  const replay = (line: Line) => {
    const t = tape.current
    if (!t?.parts.length) return
    const src = URL.createObjectURL(new Blob(t.parts, { type: t.recorder.mimeType }))
    setClip({
      title: 'What you signed',
      signed: line.signed.text,
      src,
      from: Math.max(0, line.signed.start - t.zero - 0.5),
      to: line.signed.end - t.zero + 0.3,
    })
  }
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([report(meeting, name.trim(), new Date())], { type: 'text/plain' }))
    a.download = 'spoken-for.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const open = meeting.lines.filter(isOpen).length
  const heardAll = meeting.lines.every((l) => l.status === 'same' || l.status === 'fixed')
  const list = {
    meeting,
    replies,
    onAsk: ask,
    onDismiss: dismiss,
    onTakeBack: dismiss,
    onReplay: replay,
    onCorrect: correct,
    onSignedBack: (l: Line) => sign(l.signed.text, heardFor(meeting, l), toMark(l)),
  }

  if (live.state === 'off' || live.state === 'ended')
    return (
      <>
        <header className="top">
          <div>
            {meeting.lines.length ? (
              <>
                <h1>Go over it with your interpreter while you both remember it.</h1>
                <p>
                  {live.reading.ended === 'time' && 'Six minutes are up, the length of one session on this site. '}
                  {open
                    ? `${open === 1 ? 'One line is' : `${open} lines are`} still open.`
                    : !heardAll
                      ? 'Nothing is left to check.'
                      : meeting.lines.length === 1
                        ? 'The room heard your line as you signed it.'
                        : `The room heard all ${meeting.lines.length} lines as you signed them.`}
                </p>
              </>
            ) : (
              <>
                <h1>Put this screen where you can see it, with the camera on you. It shows what your interpreter says for you.</h1>
                <p>Once it starts, a code appears for your interpreter’s phone. They see only what you ask them to say again.</p>
              </>
            )}
          </div>
          {meeting.lines.length > 0 && (
            <div className="top-actions">
              <button onClick={save}>Save as text</button>
              <button className="soft" onClick={() => location.reload()}>
                New meeting
              </button>
            </div>
          )}
        </header>
        {(note ?? live.error) && (
          <p className="problem" role="alert">
            {note ?? live.error}
          </p>
        )}
        {meeting.lines.length ? (
          <CheckList {...list} onAsk={undefined} />
        ) : (
          <div className="setup-page">
            <form
              className="setup"
              onSubmit={(e) => {
                e.preventDefault()
                void begin()
              }}
            >
              <label>
                Your name
                <input value={name} maxLength={40} required autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
              </label>
              <fieldset>
                <legend>Where is your interpreter’s voice?</legend>
                <label>
                  <input type="radio" name="from" checked={from === 'room'} onChange={() => setFrom('room')} /> In this room
                </label>
                <label>
                  <input type="radio" name="from" checked={from === 'tab'} onChange={() => setFrom('tab')} /> In a video call, in another
                  tab
                </label>
              </fieldset>
              <Agree agreed={agreed} onChange={setAgreed} />
              <div className="choice">
                <button disabled={!agreed || !name.trim()}>Start</button>
                {(!agreed || !name.trim()) && (
                  <p className="none">Needs {[!name.trim() && 'your name', !agreed && 'your agreement'].filter(Boolean).join(' and ')}.</p>
                )}
              </div>
            </form>
            <Preview />
          </div>
        )}
        {clip && <Clip clip={clip} onClose={() => setClip(null)} />}
      </>
    )

  const asked = [...meeting.lines].reverse().find((l) => isOpen(l) && replies[l.signed.id])
  return (
    <>
      <header className="top">
        <div>
          <h1>
            {live.state === 'waiting'
              ? `Waiting for a free place${live.reading.queue ? `, number ${live.reading.queue}` : ''}.`
              : live.state === 'opening'
                ? 'Opening the session…'
                : open
                  ? `${open === 1 ? 'One line' : `${open} lines`} to check.`
                  : 'Sign as you always do. What the room hears appears here.'}
          </h1>
        </div>
        <div className="top-actions">
          <button className="soft" onClick={finish}>
            End meeting
          </button>
        </div>
      </header>
      {live.tooFew && <TooFew />}
      <Stage
        {...list}
        picture={<Live stream={camera} label="You" mirror />}
        aside={
          <>
            <h2>{there ? 'Your interpreter is connected' : 'For your interpreter’s phone'}</h2>
            {there ? (
              <div className="phone small">
                {asked ? (
                  <>
                    <p className="say">{request(asked.signed.text, asked.findings)}</p>
                    <p>{REPLY[replies[asked.signed.id]!]}</p>
                  </>
                ) : (
                  <p>They see what you ask for, and nothing else.</p>
                )}
              </div>
            ) : (
              <div className="invite">
                <div dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code for the interpreter’s link" />
                <button className="soft" onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true))}>
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
              </div>
            )}
          </>
        }
        hearing={live.reading.hearing}
        signing={live.reading.signingSince}
        now={live.now}
        idle="Nobody has spoken yet."
      />
      {clip && <Clip clip={clip} onClose={() => setClip(null)} />}
    </>
  )
}
