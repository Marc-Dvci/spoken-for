import type { Request } from '../core/room.ts'

const WHY: Record<Request['kind'], string> = {
  number: 'A number came out differently.',
  negation: 'It came out as the opposite.',
  hedge: 'It was signed without “maybe”.',
  smaller: 'It was their own work.',
  missing: 'This one has not been said yet.',
}

type Props = {
  name: string
  asks: readonly Request[]
  done: ReadonlySet<string>
  saying: ReadonlySet<string>
  onSaying: (id: string) => void
  onLater: (id: string) => void
  /** Leaves out what the room heard, where the signer's screen shows it already. */
  small?: boolean
}

/** What the interpreter sees: one request at a time, worded like the feed a team partner gives. */
export function Phone({ name, asks, done, saying, onSaying, onLater, small }: Props) {
  const open = asks.filter((a) => !done.has(a.id))
  const next = open[0]
  return (
    <div className={small ? 'phone small' : 'phone'}>
      {!small && <p className="phone-who">Interpreting for {name}</p>}
      {next ? (
        <div className="feed" key={next.id} role="alert">
          <p>{WHY[next.kind]} Please say:</p>
          <p className="say">{next.say}</p>
          {!small && next.heard && <p className="was">The room heard: {next.heard}</p>}
          {saying.has(next.id) ? (
            <p role="status">Thank you. Listening for it.</p>
          ) : (
            <div className="feed-actions">
              <button onClick={() => onSaying(next.id)}>I’ll say it now</button>
              <button className="soft" onClick={() => onLater(next.id)}>
                {small ? 'Later' : 'In a moment'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="calm">{asks.length ? 'All said.' : `When ${name} wants something said again, it appears here.`}</p>
      )}
      {open.length > 1 && <p className="more">{open.length - 1} more after this one</p>}
    </div>
  )
}
