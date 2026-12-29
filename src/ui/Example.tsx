import { useEffect, useState } from 'react'
import { heardFor } from '../core/session.ts'
import type { Scene } from '../core/timeline.ts'
import { Clip, type ClipOf } from './Clip.tsx'
import { isOpen, toMark } from './CheckList.tsx'
import { Phone } from './Phone.tsx'
import { follow } from './router.ts'
import { Stage } from './Stage.tsx'
import { useScene } from './useScene.ts'

export function Example() {
  const [scene, setScene] = useState<Scene | null>(null)
  useEffect(() => {
    void fetch('/example/scene.json')
      .then((r) => r.json())
      .then(setScene)
  }, [])
  return scene ? <Playing scene={scene} /> : <div className="stage waiting" aria-busy="true" />
}

function Playing({ scene }: { scene: Scene }) {
  const s = useScene(scene)
  const [clip, setClip] = useState<ClipOf | null>(null)
  const open = s.meeting.lines.filter(isOpen).length
  return (
    <>
      <header className="top">
        <div>
          <h1>Dana signs in a yearly review, and an interpreter says it aloud. This screen shows what the room hears.</h1>
          <p>
            {open ? (
              <>
                <strong className="count">{open === 1 ? 'One line' : `${open} lines`} to check.</strong> Ask for one again, and the
                interpreter’s phone shows what to say.
              </>
            ) : s.ended ? (
              s.meeting.lines.some((l) => l.status === 'fine') ? (
                'Nothing is left to check.'
              ) : (
                'The room has now heard everything as it was signed.'
              )
            ) : (
              'Lines that came out differently are marked a few seconds later.'
            )}
          </p>
        </div>
        <div className="top-actions">
          <button className="soft" aria-pressed={s.sounds} onClick={() => s.setSounds(!s.sounds)}>
            {s.sounds ? 'Sound on' : 'Sound off'}
          </button>
          <button className="soft" onClick={s.again}>
            Start over
          </button>
          <a className="button" {...follow('/alone')}>
            Try it yourself
          </a>
        </div>
      </header>
      <Stage
        picture={
          <>
            <video ref={s.picture} src="/example/signer.mp4" muted playsInline preload="auto" aria-label="Dana signing" />
            <video
              className={s.resting ? 'resting on' : 'resting'}
              src="/example/resting.mp4"
              muted
              loop
              autoPlay
              playsInline
              aria-hidden="true"
            />
            {s.blocked && (
              <button className="start" onClick={s.play}>
                Play
              </button>
            )}
          </>
        }
        aside={
          <>
            <h2>The interpreter’s phone</h2>
            <Phone small name="Dana" asks={s.asks} done={s.done} saying={s.saying} onSaying={s.sayAgain} onLater={s.later} />
          </>
        }
        meeting={s.meeting}
        hearing={s.hearing}
        signing={s.signing}
        now={s.now}
        replies={s.replies}
        idle="Nobody has spoken yet."
        onAsk={s.ask}
        onDismiss={s.dismiss}
        onReplay={(l) =>
          setClip({
            title: 'What Dana signed',
            signed: l.signed.text,
            src: '/example/signer.mp4',
            from: l.signed.start - 0.6,
            to: l.signed.end,
          })
        }
        onSignedBack={(l) => {
          const heard = heardFor(s.meeting, l)
          const file = scene.signedBack[heard]
          if (file)
            setClip({ title: 'What the room heard, signed', signed: l.signed.text, heard, findings: toMark(l), src: `/example/${file}` })
        }}
      />
      <p className="source">
        This session was read by IRIS 5 Gaze in one live call on 29 December 2026. The signer is Sign-Speak’s avatar.
      </p>
      {clip && <Clip clip={clip} onClose={() => setClip(null)} />}
    </>
  )
}
