import { useEffect, useRef, useState } from 'react'
import { isRoomCode, type Request } from '../core/room.ts'
import { joinRoom, type RoomLink } from '../live/room-link.ts'
import { Phone } from './Phone.tsx'

const add = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id])

/** The page the interpreter opens on their own phone, from the signer's link or QR code. */
export function Interpreter({ code }: { code: string }) {
  const [name, setName] = useState('the signer')
  const [asks, setAsks] = useState<Request[]>([])
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const [saying, setSaying] = useState<ReadonlySet<string>>(new Set())
  const [up, setUp] = useState(false)
  const [signer, setSigner] = useState(false)
  const [met, setMet] = useState(false)
  const link = useRef<RoomLink<'interpreter'> | null>(null)
  const valid = isRoomCode(code)

  useEffect(() => {
    if (!valid) return
    const room = joinRoom(
      code,
      'interpreter',
      (m) => {
        if (m.type === 'here') {
          setSigner(m.signer)
          if (m.signer) setMet(true)
        }
        if (m.type === 'hello') setName(m.name || 'the signer')
        if (m.type === 'done') setDone((d) => add(d, m.id))
        if (m.type === 'ask') {
          setAsks((a) => [...a.filter((x) => x.id !== m.id), m])
          navigator.vibrate?.([90, 60, 90])
        }
      },
      setUp,
    )
    link.current = room
    return room.close
  }, [code, valid])

  if (!valid)
    return (
      <div className="interpreter">
        <h1>This link is missing part of its code. Ask for the link again.</h1>
      </div>
    )
  return (
    <div className="interpreter">
      <header>
        <span className="mark">
          <span className="hand">Spoken</span> For
        </span>
        <p className={signer && up ? 'phone-link on' : 'phone-link'} role="status">
          {!up ? 'Connecting…' : signer ? 'Connected' : met ? 'Waiting for the signer to come back' : 'Waiting for the signer'}
        </p>
      </header>
      <Phone
        name={name}
        asks={asks}
        done={done}
        saying={saying}
        onSaying={(id) => {
          setSaying((s) => add(s, id))
          link.current?.send({ type: 'saying', id })
        }}
        onLater={(id) => {
          setAsks((a) => [...a.filter((x) => x.id !== id), ...a.filter((x) => x.id === id)])
          link.current?.send({ type: 'later', id })
        }}
      />
    </div>
  )
}
