import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Line, Meeting } from '../core/session.ts'
import type { Voiced } from '../core/types.ts'
import { Marked } from './Marked.tsx'

/** Pixels per second. */
const PX = 56
/** Seconds between the hands coming up and the moment signing is noticed. */
const RAISED = 1.2

type Props = { meeting: Meeting; hearing: string; signingSince: number | null; now: () => number }

/**
 * The strip film dubbers read from: dialogue lettered by hand on a band that runs past a sync line. The upper lane is what the hands
 * said, the lower lane what the voice said. A sentence nobody voiced leaves a hole.
 */
export function Band({ meeting, hearing, signingSince, now }: Props) {
  const sync = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLDivElement>(null)
  useFrames(() => {
    if (!strip.current || !sync.current || !names.current) return
    const x = sync.current.offsetLeft - now() * PX
    strip.current.style.transform = `translate3d(${x}px,0,0)`
    for (const lane of ['.signed', '.voiced, .hole']) hold(strip.current.querySelectorAll<HTMLElement>(lane), x, names.current.offsetWidth)
  })
  const [hearingSince, setHearingSince] = useState(0)
  const talking = hearing !== ''
  useLayoutEffect(() => {
    if (talking) setHearingSince(now() - 0.9)
  }, [talking, now])
  const matched = new Map<string, Line>()
  for (const l of meeting.lines) for (const id of [...l.voiced, ...l.fixedBy]) matched.set(id, l)
  // Short remarks that follow each other share one cell, so "Good." is not squeezed out by the next words.
  // The words being said right now take their place in the lane like any other line, so they never run over the one before.
  const saying = talking ? [{ id: 'saying', start: hearingSince, end: hearingSince + hearing.length * 0.06, text: hearing }] : []
  const grouped: Voiced[] = []
  for (const v of [...meeting.heard, ...saying]) {
    const before = grouped.at(-1)
    if (before && matched.get(before.id) === matched.get(v.id) && v.start - before.end < 1.2)
      grouped[grouped.length - 1] = { ...before, end: v.end, text: `${before.text} ${v.text}` }
    else grouped.push(v)
  }

  return (
    <div className="band" aria-hidden="true">
      <div className="band-strip" ref={strip}>
        {meeting.lines.map((l) => (
          <Cell
            key={l.signed.id}
            className="signed"
            start={l.signed.start}
            end={l.signed.end}
            room={after(
              [...meeting.lines.map((x) => x.signed.start), ...(signingSince === null ? [] : [signingSince - RAISED])],
              l.signed.start,
            )}
          >
            <Marked text={l.signed.text} findings={l.status === 'check' ? l.findings : []} side="signedWords" />
          </Cell>
        ))}
        {signingSince !== null && <Growing className="signed" start={signingSince - RAISED} now={now} text="signing" />}
        {grouped.map((v) => {
          const l = matched.get(v.id)
          const wrong = l !== undefined && l.findings.length > 0 && !l.fixedBy.includes(v.id)
          return (
            <Cell
              key={v.id}
              className={`voiced ${!l ? 'other' : wrong ? 'wrong' : ''}`}
              start={v.start}
              end={v.end}
              room={after(
                grouped.map((x) => x.start),
                v.start,
              )}
            >
              <Marked text={v.text} findings={wrong ? l.findings : []} side="voicedWords" />
            </Cell>
          )
        })}
        {meeting.lines
          .filter((l) => (l.findings[0]?.kind === 'missing' || l.status === 'fine') && !l.voiced.length)
          .map((l) => (
            <div key={l.signed.id} className="hole" style={place(l.signed.start, l.signed.end)}>
              not said
            </div>
          ))}
      </div>
      <div className="band-names" ref={names}>
        <span className="hand" data-short="Signed">
          <b>You signed</b>
        </span>
        <span data-short="Heard">
          <b>The room heard</b>
        </span>
      </div>
      <div className="sync" ref={sync} />
    </div>
  )
}

/** A line that reaches the names stops there, whole, until the next one in its lane pushes it out. */
function hold(lane: NodeListOf<HTMLElement>, x: number, edge: number): void {
  const items = [...lane].map((e) => ({ e, left: parseFloat(e.style.left) + x })).sort((a, b) => a.left - b.left)
  items.forEach(({ e, left }, i) => {
    const width = e.querySelector('span')?.offsetWidth ?? e.offsetWidth
    const at = Math.max(left, Math.min(edge, (items[i + 1]?.left ?? Infinity) - width - 16))
    e.style.transform = at === left ? '' : `translateX(${at - left}px)`
    e.style.opacity = at >= edge ? '' : String(Math.max(0, 1 - (edge - at) / 40))
  })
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

const place = (start: number, end: number) => ({ left: start * PX, width: Math.max(0.5, end - start) * PX })

/** The seconds a line may take on the band: until the next one starts in the same lane. */
const after = (starts: number[], start: number): number => Math.min(7, ...starts.filter((s) => s > start + 0.01).map((s) => s - start))

type CellProps = { className: string; start: number; end: number; room: number; children: ReactNode }
/** The words get the free space up to the next line. The bar under them lasts as long as they did in the room. */
function Cell({ className, start, end, room, children }: CellProps) {
  return (
    <div className={`cell ${className}`} style={{ left: start * PX, width: room * PX - 10 }}>
      <span>{children}</span>
      <i style={{ width: Math.min(room, end - start) * PX - 6 }} />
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
