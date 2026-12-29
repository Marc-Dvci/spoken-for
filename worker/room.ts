import { DurableObject } from 'cloudflare:workers'
import { readMessage, type Role } from '../src/core/room.ts'

/**
 * Joins the signer's screen and the interpreter's phone. It passes messages between the two and keeps none of them: a message for
 * somebody who isn't there is dropped.
 */
export class Room extends DurableObject {
  override async fetch(request: Request): Promise<Response> {
    const role: Role = new URL(request.url).searchParams.get('role') === 'interpreter' ? 'interpreter' : 'signer'
    if (this.ctx.getWebSockets(role).length >= 3) return new Response('This room is full.', { status: 409 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server, [role])
    this.announce()
    return new Response(null, { status: 101, webSocket: client })
  }

  override webSocketMessage(from: WebSocket, data: string | ArrayBuffer): void {
    const role = this.ctx.getTags(from)[0] as Role
    const message = readMessage(data, role)
    if (!message) return
    for (const ws of this.ctx.getWebSockets(role === 'signer' ? 'interpreter' : 'signer')) ws.send(JSON.stringify(message))
  }

  override webSocketClose(ws: WebSocket): void {
    ws.close()
    this.announce(ws)
  }

  private announce(leaving?: WebSocket): void {
    const count = (role: Role) => this.ctx.getWebSockets(role).filter((ws) => ws !== leaving).length
    const here = JSON.stringify({ type: 'here', signer: count('signer') > 0, interpreter: count('interpreter') > 0 })
    for (const ws of this.ctx.getWebSockets()) if (ws !== leaving) ws.send(here)
  }
}
