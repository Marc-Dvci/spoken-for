import type { Answer } from '../core/prompt.ts'
import type { Question } from '../core/session.ts'
import type { Grant } from '../live/call.ts'

export class ApiError extends Error {}

async function post(path: string, body: unknown, ms = 25_000): Promise<Response> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  }).catch(() => {
    throw new ApiError('The server did not answer. Check your connection and try again.')
  })
  if (r.ok) return r
  const e = (await r.json().catch(() => null)) as { error?: { message?: string } } | null
  throw new ApiError(e?.error?.message ?? 'Something went wrong on the server. Try again in a moment.')
}

export const openSession = async (mode: 'meeting' | 'alone' | 'sample', agreed: boolean): Promise<Grant> =>
  (await post('/api/session', { mode, agreed })).json() as Promise<Grant>

/** Hands back the minutes a session did not use. It also gets through while the page is closing. */
export const endSession = (ticket: string): void => void navigator.sendBeacon('/api/session/end', JSON.stringify({ ticket }))

/** The model reads the meaning. Without an answer in time, the fixed rules decide alone. */
export const readMeaning = async (q: Question): Promise<Answer | null> => {
  try {
    return (await (await post('/api/meaning', { signed: q.signed, heard: q.heard }, 9_000)).json()) as Answer
  } catch {
    return null
  }
}

/** Tells Sign-Speak what a misread line should have said. */
export const reportMisreading = async (segment: string, correction: string): Promise<void> => {
  await post('/api/misreading', { segment, correction }).catch(() => undefined)
}

/** The address of a clip of the avatar signing one heard line. It takes about five seconds. */
export const signedClip = async (text: string): Promise<string> =>
  ((await (await post('/api/signed', { text })).json()) as { src: string }).src

export const speech = async (text: string): Promise<ArrayBuffer> => (await post('/api/speech', { text })).arrayBuffer()
