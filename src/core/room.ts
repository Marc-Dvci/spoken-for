import { KINDS, type Kind } from './types.ts'

export type Role = 'signer' | 'interpreter'

/** What the signer asks the interpreter to say. */
export type Request = { type: 'ask'; id: string; kind: Kind; say: string; heard: string }
export type FromSigner = Request | { type: 'done'; id: string } | { type: 'hello'; name: string }
export type FromInterpreter = { type: 'saying'; id: string } | { type: 'later'; id: string }
export type Here = { type: 'here'; signer: boolean; interpreter: boolean }

const CODE = 'BCDFGHJKMNPQRSTVWXZ23456789'

/** A room code without vowels or look-alike characters. */
export const roomCode = (random: (n: number) => number): string => Array.from({ length: 6 }, () => CODE[random(CODE.length)]).join('')
export const isRoomCode = (s: string): boolean => s.length === 6 && [...s].every((c) => CODE.includes(c))

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

/** Lets through only the messages a role may send, and only their known fields. */
export function readMessage(data: string | ArrayBuffer, role: Role): FromSigner | FromInterpreter | null {
  if (typeof data !== 'string' || data.length > 2000) return null
  let m: Record<string, unknown>
  try {
    m = JSON.parse(data) as Record<string, unknown>
  } catch {
    return null
  }
  if (typeof m !== 'object' || m === null) return null
  if (role === 'interpreter') {
    return (m.type === 'saying' || m.type === 'later') && text(m.id, 80) ? { type: m.type, id: m.id } : null
  }
  if (m.type === 'hello' && text(m.name, 60)) return { type: 'hello', name: m.name }
  if (m.type === 'done' && text(m.id, 80)) return { type: 'done', id: m.id }
  if (m.type === 'ask' && text(m.id, 80) && text(m.say, 400) && text(m.heard, 400) && KINDS.includes(m.kind as Kind))
    return { type: 'ask', id: m.id, kind: m.kind as Kind, say: m.say, heard: m.heard }
  return null
}
