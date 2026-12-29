import type { Answer } from '../core/prompt.ts'
import type { Question } from '../core/session.ts'
import type { Grant } from '../live/call.ts'

const CODE = 'spoken-for-code'

/** While the site is closed, the word in `?code=` is kept for the visit. */
export function rememberCode(): void {
  const code = new URLSearchParams(location.search).get('code')
  if (code) sessionStorage.setItem(CODE, code)
}
export const accessCode = (): string => sessionStorage.getItem(CODE) ?? ''

export class ApiError extends Error {}

async function post(path: string, body: unknown, ms = 25_000): Promise<Response> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessCode() ? { 'X-Access-Code': accessCode() } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  }).catch(() => {
    throw new ApiError('The server did not answer. Check your connection and try again.')
  })
  if (r.ok) return r
  const e = (await r.json().catch(() => null)) as { error?: { message?: string } } | null
  throw new ApiError(e?.error?.message ?? 'Something went wrong on the server. Try again in a moment.')
}

export const openSession = async (mode: 'meeting' | 'example' | 'alone', agreed: boolean, signedBack = false): Promise<Grant> =>
  (await post('/api/session', { mode, agreed, signedBack })).json() as Promise<Grant>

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

export const speech = async (text: string): Promise<ArrayBuffer> => (await post('/api/speech', { text })).arrayBuffer()
