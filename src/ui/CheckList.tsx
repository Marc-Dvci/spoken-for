import { useState } from 'react'
import { heardFor, type Line, type Meeting } from '../core/session.ts'
import type { Finding } from '../core/types.ts'
import { Headline } from './Headline.tsx'
import { Marked } from './Marked.tsx'

export type Reply = 'sent' | 'saying' | 'later'
type Props = {
  meeting: Meeting
  replies: Readonly<Record<string, Reply>>
  /** Left out once the meeting is over: nobody can say it again. */
  onAsk?: (line: Line) => void
  onDismiss: (line: Line) => void
  /** Withdraws a request already sent to the interpreter. */
  onTakeBack?: (line: Line) => void
  /** Plays the moment the line was signed. */
  onReplay?: (line: Line) => void
  /** Shows what the room heard, signed by the avatar. */
  onSignedBack?: (line: Line) => void
  /** The signer writes what they signed, when IRIS 5 misread it. */
  onCorrect?: (line: Line, text: string) => void
}

const STATE: Record<Line['status'], string> = {
  waiting: 'Listening for it',
  same: 'Heard as signed',
  check: '',
  unsaid: '',
  fixed: 'Said again, heard as signed',
  fine: 'You said it’s fine',
}
export const REPLY: Record<Reply, string> = {
  sent: 'Sent to your interpreter.',
  saying: 'Your interpreter is saying it.',
  later: 'Your interpreter will say it in a moment.',
}

export const isOpen = (l: Line): boolean => l.status === 'check' || l.status === 'unsaid'
/** The words to mark in a line, as long as it is open. */
export const toMark = (l: Line): Finding[] => (isOpen(l) ? l.findings : [])

/** Every signed line beside what the room heard, newest first. The ones to check carry their action. */
export function CheckList({ meeting, replies, onAsk, onDismiss, onTakeBack, onReplay, onSignedBack, onCorrect }: Props) {
  const [editing, setEditing] = useState<string | null>(null)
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
                {editing === l.signed.id ? (
                  <Rewrite
                    text={l.signed.text}
                    onDone={(text) => {
                      setEditing(null)
                      if (text && text !== l.signed.text) onCorrect?.(l, text)
                    }}
                  />
                ) : (
                  <span className="hand">
                    <Marked text={l.signed.text} findings={toMark(l)} side="signedWords" />
                  </span>
                )}
                <div className="links">
                  {onReplay && (
                    <button className="link" onClick={() => onReplay(l)}>
                      Replay
                    </button>
                  )}
                  {onCorrect && editing !== l.signed.id && (
                    <button className="link" onClick={() => setEditing(l.signed.id)}>
                      I signed something else
                    </button>
                  )}
                </div>
              </td>
              <td>
                {heard ? (
                  <Marked text={heard} findings={toMark(l)} side="voicedWords" />
                ) : (
                  <span className="none">{l.status === 'waiting' ? '…' : l.status === 'fine' ? 'Nothing' : 'Nothing yet'}</span>
                )}
                {heard && onSignedBack && (
                  <div className="links">
                    <button className="link" onClick={() => onSignedBack(l)}>
                      See it signed
                    </button>
                  </div>
                )}
              </td>
              <td>
                {!isOpen(l) ? (
                  STATE[l.status]
                ) : reply && onAsk ? (
                  <span className="actions">
                    <span role="status">{REPLY[reply]}</span>
                    {onTakeBack && (
                      <button className="link" onClick={() => onTakeBack(l)}>
                        Take it back
                      </button>
                    )}
                  </span>
                ) : (
                  <span className="actions">
                    <Headline findings={l.findings} />
                    {onAsk && (
                      <button className="soft" onClick={() => onAsk(l)}>
                        Ask to say it again
                      </button>
                    )}
                    <button className="link" onClick={() => onDismiss(l)}>
                      It’s fine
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

function Rewrite({ text, onDone }: { text: string; onDone: (text: string) => void }) {
  const [value, setValue] = useState(text)
  return (
    <form
      className="rewrite"
      onSubmit={(e) => {
        e.preventDefault()
        onDone(value.trim())
      }}
    >
      <input autoFocus aria-label="What you signed" value={value} maxLength={300} onChange={(e) => setValue(e.target.value)} />
      <button>Save</button>
    </form>
  )
}
