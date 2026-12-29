import type { ReactNode } from 'react'
import type { Line, Meeting } from '../core/session.ts'
import { Band } from './Band.tsx'
import { CheckList, isOpen, type Reply } from './CheckList.tsx'
import { Headline } from './Headline.tsx'
import { Marked } from './Marked.tsx'

type Props = {
  picture: ReactNode
  aside: ReactNode
  meeting: Meeting
  hearing: string
  signing: number | null
  now: () => number
  replies: Readonly<Record<string, Reply>>
  idle: string
  onAsk: (line: Line) => void
  onDismiss: (line: Line) => void
  onTakeBack?: (line: Line) => void
  onReplay?: (line: Line) => void
  onSignedBack?: (line: Line) => void
  onCorrect?: (line: Line, text: string) => void
}

/** The working screen, the same for the example and for a real meeting. */
export function Stage({
  picture,
  aside,
  meeting,
  hearing,
  signing,
  now,
  replies,
  idle,
  onAsk,
  onDismiss,
  onTakeBack,
  onReplay,
  onSignedBack,
  onCorrect,
}: Props) {
  const last = meeting.heard.at(-1)
  const source = last && meeting.lines.find((l) => isOpen(l) && l.voiced.includes(last.id))
  const next = [...meeting.lines].reverse().find((l) => isOpen(l) && !replies[l.signed.id])
  return (
    <>
      <section className="stage">
        <div className="picture">
          {picture}
          {signing !== null && <span className="state on">Signing</span>}
        </div>
        <div className="hears">
          <h2>The room hears</h2>
          <p className="loud" aria-live="polite">
            {hearing ||
              (last ? (
                <Marked text={last.text} findings={source?.findings ?? []} side="voicedWords" />
              ) : (
                <span className="none">{idle}</span>
              ))}
          </p>
          <div className="next" role="status">
            {next && (
              <>
                <p>
                  <Headline findings={next.findings} />
                  <span className="hand">{next.signed.text}</span>
                </p>
                <button onClick={() => onAsk(next)}>Ask to say it again</button>
              </>
            )}
          </div>
        </div>
        <aside>{aside}</aside>
      </section>
      <Band meeting={meeting} hearing={hearing} signingSince={signing} now={now} />
      {meeting.lines.length > 0 && (
        <CheckList
          meeting={meeting}
          replies={replies}
          onAsk={onAsk}
          onDismiss={onDismiss}
          onTakeBack={onTakeBack}
          onReplay={onReplay}
          onSignedBack={onSignedBack}
          onCorrect={onCorrect}
        />
      )}
    </>
  )
}
