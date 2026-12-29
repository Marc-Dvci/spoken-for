import { headline } from '../core/ask.ts'
import { heardFor, type Line, type Meeting } from '../core/session.ts'
import { Marked } from './Marked.tsx'

export type Reply = 'sent' | 'saying' | 'later'
type Props = {
  meeting: Meeting
  replies: Readonly<Record<string, Reply>>
  onAsk: (line: Line) => void
  onDismiss: (line: Line) => void
  /** Plays the moment the line was signed. */
  onReplay?: (line: Line) => void
  /** Shows what the room heard, signed by the avatar. */
  onSignedBack?: (line: Line) => void
}

const STATE: Record<Line['status'], string> = {
  waiting: 'Listening for it',
  same: 'Heard as signed',
  check: '',
  unsaid: '',
  fixed: 'Said again, heard as signed',
}
const REPLY: Record<Reply, string> = {
  sent: 'Sent to your interpreter.',
  saying: 'Your interpreter is saying it.',
  later: 'Your interpreter will say it in a moment.',
}

export const isOpen = (l: Line): boolean => l.status === 'check' || l.status === 'unsaid'

/** Every signed line beside what the room heard, newest first. The ones to check carry their action. */
export function CheckList({ meeting, replies, onAsk, onDismiss, onReplay, onSignedBack }: Props) {
  return (
    <table className="lines">
      <thead>
        <tr>
          <th scope="col">You signed</th>
          <th scope="col">The room heard</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {[...meeting.lines].reverse().map((l) => {
          const heard = heardFor(meeting, l)
          const reply = replies[l.signed.id]
          return (
            <tr key={l.signed.id} className={l.status}>
              <td>
                <span className="hand">
                  <Marked text={l.signed.text} findings={isOpen(l) ? l.findings : []} side="signedWords" />
                </span>
                {onReplay && (
                  <button className="link" onClick={() => onReplay(l)}>
                    Replay
                  </button>
                )}
              </td>
              <td>
                {heard ? (
                  <Marked text={heard} findings={isOpen(l) ? l.findings : []} side="voicedWords" />
                ) : (
                  <span className="none">{l.status === 'waiting' ? '…' : 'Nothing'}</span>
                )}
                {heard && onSignedBack && (
                  <button className="link" onClick={() => onSignedBack(l)}>
                    See it signed
                  </button>
                )}
              </td>
              <td>
                {!isOpen(l) ? (
                  STATE[l.status]
                ) : reply ? (
                  <span role="status">{REPLY[reply]}</span>
                ) : (
                  <span className="actions">
                    <strong>{headline(l.findings)}</strong>
                    <button onClick={() => onAsk(l)}>Ask to say it again</button>
                    <button className="link" onClick={() => onDismiss(l)}>
                      It was fine
                    </button>
                  </span>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
