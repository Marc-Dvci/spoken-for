import { useCallback, useEffect, useRef, useState } from 'react'
import { headline } from '../core/ask.ts'
import { twist } from '../core/twist.ts'
import { judgeOne } from '../core/verdict.ts'
import { likeness } from '../core/words.ts'
import { Agree } from './Agree.tsx'
import { openSession, speech, writtenDown } from './api.ts'
import { filmTrack, openCamera } from './camera.ts'
import { Live } from './Live.tsx'
import { Marked } from './Marked.tsx'
import { TooFew } from './TooFew.tsx'
import { problem, useLive } from './useLive.ts'

type Step = 'choose' | 'ready' | 'signing' | 'reading' | 'speaking' | 'guess' | 'answer'

const SAMPLES = [
  ['two', 'I finished the report in two weeks.'],
  ['move', 'I do not want to move to another team.'],
  ['camp', 'I planned the summer camp for the children.'],
] as const

/** One signed sentence, said aloud by the app with one thing changed on the way. It shows what signing through a voice is like. */
export function Alone() {
  const live = useLive()
  const [step, setStep] = useState<Step>('choose')
  const [agreed, setAgreed] = useState(false)
  const [camera, setCamera] = useState<MediaStream | null>(null)
  const [sample, setSample] = useState<string | null>(null)
  const [guess, setGuess] = useState<boolean | null>(null)
  const [voice, setVoice] = useState<{ text: string; clip: ArrayBuffer } | null>(null)
  const [written, setWritten] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const film = useRef<HTMLVideoElement>(null)
  const audio = useRef<{ context: AudioContext; out: MediaStreamAudioDestinationNode } | null>(null)
  const cleanup = useRef<(() => void)[]>([])

  const close = useCallback(() => {
    live.stop()
    cleanup.current.splice(0).forEach((f) => f())
    void audio.current?.context.close()
    audio.current = null
  }, [live])
  const closing = useRef(close)
  useEffect(() => {
    closing.current = close
  })
  useEffect(() => () => closing.current(), [])
  useEffect(() => () => camera?.getTracks().forEach((t) => t.stop()), [camera])

  const signed = live.reading.signed.map((s) => s.text).join(' ')
  const speak = useCallback(async (text: string) => {
    setStep('speaking')
    try {
      const { context, out } = audio.current!
      const line = twist(text, Math.random).text
      const clip = await speech(line)
      setVoice({ text: line, clip: clip.slice(0) })
      const sound = await context.decodeAudioData(clip)
      const source = context.createBufferSource()
      source.buffer = sound
      // The visitor's speakers and the call's microphone get the same sound, so speech recognition really hears it.
      source.connect(context.destination)
      source.connect(out)
      source.onended = () => setStep('guess')
      source.start()
    } catch (e) {
      closing.current()
      setNote(problem(e))
      setStep('ready')
    }
  }, [])

  // The signed line arrives once recognition stops: that is when the voice speaks.
  useEffect(() => {
    if (step === 'reading' && signed) void speak(signed)
  }, [step, signed, speak])
  useEffect(() => {
    if (step !== 'reading' || signed) return
    const timer = setTimeout(() => {
      closing.current()
      setNote('IRIS 5 could not read that one. Keep your face and both hands in the picture, and sign it again.')
      setStep('ready')
    }, 14_000)
    return () => clearTimeout(timer)
  }, [step, signed])

  const chooseCamera = async () => {
    try {
      setCamera(await openCamera())
      setSample(null)
      setStep('ready')
      setNote(null)
    } catch (e) {
      setNote(problem(e))
    }
  }

  const begin = async () => {
    close()
    setNote(null)
    setGuess(null)
    setVoice(null)
    setWritten(null)
    let context: AudioContext
    let out: MediaStreamAudioDestinationNode
    try {
      context = new AudioContext()
      out = context.createMediaStreamDestination()
      // Without a source, the browser stops sending sound once the voice has ended, and speech recognition waits for its silence for ever.
      const silence = context.createConstantSource()
      silence.offset.value = 0
      silence.connect(out)
      silence.start()
    } catch {
      return setNote('This browser cannot play or send sound. Open the page in Chrome, Edge, Firefox or Safari.')
    }
    audio.current = { context, out }
    let picture = camera?.getVideoTracks()[0]
    if (sample && film.current) {
      const f = filmTrack(film.current)
      cleanup.current.push(f.stop)
      picture = f.track
      film.current.currentTime = 0
      film.current.pause()
    }
    if (!picture) return
    setStep('signing')
    const call = await live.start(() => openSession(sample ? 'sample' : 'alone', agreed), picture, out.stream.getAudioTracks()[0]!)
    if (call === undefined) return
    if (!call) {
      closing.current()
      return setStep('ready')
    }
    call.send({ type: 'slr.start' })
    if (sample && film.current) {
      film.current.onended = () => finish()
      void film.current.play()
    }
  }
  const finish = () => {
    setTimeout(() => {
      live.call.current?.send({ type: 'slr.stop' })
      setStep('reading')
    }, 350)
  }
  const again = () => {
    close()
    setStep('ready')
    setGuess(null)
  }

  // What speech recognition heard, compared with what IRIS 5 read. There is one voice and one line, so nothing needs pairing.
  const inCall = live.reading.heard.map((h) => h.text).join(' ')
  // Some browsers send a page's own sound into a call garbled, or not at all. The same clip then goes to speech recognition by itself.
  const clear = inCall !== '' && voice !== null && likeness(voice.text, inCall) >= 0.6
  const heard = clear ? inCall : written === '' ? inCall : (written ?? '')
  const findings = judgeOne(signed, heard)
  const right = (findings.length === 0) === guess
  const waiting = (step === 'guess' || step === 'answer') && !heard
  const garbled = inCall !== ''
  useEffect(() => {
    if (!waiting || !voice || written !== null) return
    const timer = setTimeout(() => void writtenDown(voice.clip).then(setWritten), garbled ? 0 : 2000)
    return () => clearTimeout(timer)
  }, [waiting, voice, written, garbled])
  useEffect(() => {
    if (step !== 'answer' || heard) return
    const timer = setTimeout(() => {
      closing.current()
      setNote('Speech recognition heard nothing that time. Try it again.')
      setStep('ready')
    }, 8000)
    return () => clearTimeout(timer)
  }, [step, heard])

  // A session lasts a minute. If it ends before the sentence does, the page goes back to the start of it.
  const cut = step === 'signing' && live.state === 'ended'
  const shown = cut ? 'ready' : step
  const trouble = note ?? live.error ?? (cut ? 'The minute for this sentence is over. Start again when you are ready.' : null)

  return (
    <>
      <header className="top">
        <div>
          <h1>Sign one sentence. The app says it aloud, and it may change something on the way.</h1>
          <p>Can you tell? The answer shows what you signed beside what everybody else heard.</p>
        </div>
      </header>
      <section className="solo">
        <div className="picture">
          {sample ? (
            <>
              <video ref={film} src={`/samples/${sample}.mp4`} muted playsInline preload="auto" aria-label="The sample signer" />
              <video
                className={['reading', 'speaking', 'guess', 'answer'].includes(step) ? 'resting on' : 'resting'}
                src="/example/resting.mp4"
                muted
                loop
                autoPlay
                playsInline
                aria-hidden="true"
              />
            </>
          ) : camera ? (
            <Live stream={camera} label="Your camera" mirror />
          ) : (
            <video src="/example/resting.mp4" muted loop autoPlay playsInline aria-hidden="true" />
          )}
          {shown === 'signing' && <span className="state on">{live.state === 'on' ? 'Reading' : 'Connecting'}</span>}
        </div>
        <div className="solo-side" aria-live="polite">
          {step === 'choose' && (
            <>
              <h2>Pick a sentence, and the sample signer signs it for you</h2>
              <ul className="samples">
                {SAMPLES.map(([id, text]) => (
                  <li key={id}>
                    <button
                      className="hand"
                      onClick={() => {
                        setSample(id)
                        setCamera(null)
                        setStep('ready')
                      }}
                    >
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
              <h2>Or sign yourself</h2>
              <Agree agreed={agreed} onChange={setAgreed} />
              <div className="choice">
                <button disabled={!agreed} onClick={() => void chooseCamera()}>
                  Use my camera
                </button>
                {!agreed && <p className="none">Needs your agreement.</p>}
              </div>
            </>
          )}
          {shown === 'ready' && (
            <>
              {sample ? (
                <>
                  <h2>The sample signer will sign</h2>
                  <p className="loud hand">{SAMPLES.find(([id]) => id === sample)?.[1]}</p>
                </>
              ) : (
                <p className="loud">Sign one sentence, with a number or a “not” in it if you like.</p>
              )}
              <div className="choice">
                <button onClick={() => void begin()}>{sample ? 'Sign it' : 'Start signing'}</button>
                <button className="soft" onClick={() => setStep('choose')}>
                  Choose something else
                </button>
              </div>
            </>
          )}
          {shown === 'signing' && (
            <>
              <p className="loud">
                {live.state === 'on'
                  ? sample
                    ? 'Watch the signer.'
                    : 'Sign now.'
                  : live.state === 'waiting'
                    ? 'Waiting for a free place…'
                    : 'Opening the session…'}
              </p>
              {!sample && (
                <div className="choice">
                  <button disabled={live.state !== 'on'} onClick={finish}>
                    I’m done
                  </button>
                </div>
              )}
            </>
          )}
          {step === 'reading' && <p className="loud">IRIS 5 is reading it…</p>}
          {step === 'speaking' && <p className="loud">The app is speaking for you.</p>}
          {step === 'guess' && (
            <>
              <p className="loud">Did it say what you signed?</p>
              <div className="choice">
                {(
                  [
                    [true, 'Yes, the same'],
                    [false, 'No, something changed'],
                  ] as const
                ).map(([value, name]) => (
                  <button
                    key={name}
                    className="soft"
                    onClick={() => {
                      setGuess(value)
                      setStep('answer')
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 'answer' && !heard && <p className="loud">Speech recognition is writing it down…</p>}
          {step === 'answer' && heard && (
            <>
              <p className="loud">
                <Marked text={heard} findings={findings} side="voicedWords" />
              </p>
              <p>
                <strong>{findings.length ? headline(findings) : 'The room heard it as you signed it.'}</strong>
              </p>
              <p>
                IRIS 5 read your signing as <span className="hand">{signed}</span>
              </p>
              <p className="none">{right ? 'You were right.' : 'With only the voice, there was no way to know.'}</p>
              <div className="choice">
                <button onClick={again}>Try another sentence</button>
              </div>
            </>
          )}
          {live.tooFew && (shown === 'signing' || shown === 'reading') && <TooFew />}
          {trouble && (
            <p className="problem" role="alert">
              {trouble}
            </p>
          )}
        </div>
      </section>
    </>
  )
}
