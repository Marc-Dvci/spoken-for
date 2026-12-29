import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { Line, Meeting } from '../core/session.ts'
import { Marked } from './Marked.tsx'

/** Pixels per second. */
const PX = 92
/** Where the sync line stands, as a share of the band's width. */
const SYNC = 0.74

type Props = { meeting: Meeting; hearing: string; signingSince: number | null; now: () => number }

/**
 * The strip film dubbers read from: dialogue lettered by hand on a band that runs past a sync line. The upper lane is what the hands
 * said, the lower lane what the voice said. A sentence nobody voiced leaves a hole.
 */
export function Band({ meeting, hearing, signingSince, now }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  useFrames(() => {
    if (strip.current && frame.current) strip.current.style.transform = `translate3d(${frame.current.clientWidth * SYNC - now() * PX}px,0,0)`
  })
  const matched = new Map<string, Line>()
  for (const l of meeting.lines) for (const id of [...l.voiced, ...l.fixedBy]) matched.set(id, l)

  return (
    <div className="band" ref={frame} aria-hidden="true">
      <div className="band-strip" ref={strip}>
        {meeting.lines.map((l) => (
          <Cell key={l.signed.id} className="signed" start={l.signed.start} end={l.signed.end} text={l.signed.text}>
            <Marked text={l.signed.text} findings={l.status === 'check' ? l.findings : []} side="signedWords" />
          </Cell>
        ))}
        {signingSince !== null && <Growing className="signed" start={signingSince - 1.2} now={now} text="signing" />}
        {meeting.heard.map((v) => {
          const l = matched.get(v.id)
          const wrong = l !== undefined && l.findings.length > 0 && !l.fixedBy.includes(v.id)
          return (
            <Cell key={v.id} className={`voiced ${!l ? 'other' : wrong ? 'wrong' : ''}`} start={v.start} end={v.end} text={v.text}>
              <Marked text={v.text} findings={wrong ? l.findings : []} side="voicedWords" />
            </Cell>
          )
        })}
        {hearing && <Growing className="voiced" start={Math.max(meeting.heard.at(-1)?.end ?? 0, now() - hearing.length / 15)} now={now} text={hearing} />}
        {meeting.lines
          .filter((l) => l.findings[0]?.kind === 'missing' && !l.voiced.length)
          .map((l) => (
            <div key={l.signed.id} className="hole" style={place(l.signed.start, l.signed.end)}>
              not said
            </div>
          ))}
      </div>
      <div className="band-names">
        <span className="hand">You signed</span>
        <span>The room heard</span>
      </div>
      <div className="sync" />
    </div>
  )
}

/** Runs `draw` before every repaint. */
function useFrames(draw: () => void): void {
  const latest = useRef(draw)
  useEffect(() => {
    latest.current = draw
  })
  useEffect(() => {
    let id = 0
    const loop = () => {
      latest.current()
      id = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(id)
  }, [])
}

const place = (start: number, end: number): CSSProperties => ({ left: start * PX, width: Math.max(0.5, end - start) * PX })

let ruler: CanvasRenderingContext2D | null = null
/** Letters are drawn wider or narrower, so the words take as long on the band as they did in the room. */
function stretch(text: string, hand: boolean, width: number): number {
  ruler ??= document.createElement('canvas').getContext('2d')
  if (!ruler) return 1
  ruler.font = hand ? '600 21px "Playpen Sans Variable"' : '560 21px "Atkinson Hyperlegible Next Variable"'
  return Math.min(1.2, Math.max(0.55, (width - 6) / ruler.measureText(text).width))
}

type CellProps = { className: string; start: number; end: number; text: string; children: ReactNode }
function Cell({ className, start, end, text, children }: CellProps) {
  const width = Math.max(0.5, end - start) * PX
  return (
    <div className={`cell ${className}`} style={place(start, end)}>
      <span style={{ transform: `scaleX(${stretch(text, className === 'signed', width)})` }}>{children}</span>
    </div>
  )
}

function Growing({ className, start, now, text }: { className: string; start: number; now: () => number; text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useFrames(() => {
    if (ref.current) ref.current.style.width = `${Math.max(0, now() - start) * PX}px`
  })
  return (
    <div className={`cell growing ${className}`} ref={ref} style={{ left: start * PX }}>
      <span>{text}</span>
    </div>
  )
}
