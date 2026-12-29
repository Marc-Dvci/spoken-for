import type { FromInterpreter, FromSigner, Here, Role } from '../core/room.ts'

type Incoming<R extends Role> = Here | (R extends 'signer' ? FromInterpreter : FromSigner)
export type RoomLink<R extends Role> = { send: (m: R extends 'signer' ? FromSigner : FromInterpreter) => void; close: () => void }

/** Joins a room and comes back by itself when the connection drops. */
export function joinRoom<R extends Role>(room: string, role: R, code: string, onMessage: (m: Incoming<R>) => void, onLink: (up: boolean) => void): RoomLink<R> {
  let ws: WebSocket | null = null
  let closed = false
  let tries = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const open = () => {
    const url = new URL(`/api/room/${room}`, location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('role', role)
    if (code) url.searchParams.set('code', code)
    ws = new WebSocket(url)
    ws.onopen = () => {
      tries = 0
      onLink(true)
    }
    ws.onmessage = (e: MessageEvent<string>) => onMessage(JSON.parse(e.data) as Incoming<R>)
    ws.onclose = () => {
      onLink(false)
      if (!closed) timer = setTimeout(open, Math.min(8000, 500 * 2 ** tries++))
    }
  }
  open()
  return {
    send: (m) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
    },
    close: () => {
      closed = true
      clearTimeout(timer)
      ws?.close()
    },
  }
}
