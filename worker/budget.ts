/** The minutes of live reading given out in a day, and to whom. */
export type Ledger = {
  day: string
  used: number
  visitors: Record<string, number>
  open: Record<string, { visitor: string; minutes: number; at: number }>
}
/** `spent` minutes are gone at once: there is no session to hand any back. */
export type Ask = { day: string; visitor: string; minutes: number; perDay: number; ticket: string; at: number; spent?: boolean }

/** One address can use at most this share of a day's minutes. A whole office can sit behind one address. */
export const VISITOR_SHARE = 0.7

/** Sets a session's minutes aside if they fit in what is left of the day. A new day starts from zero. */
export function reserve(stored: Ledger | undefined, ask: Ask): { ok: boolean; reason?: 'day' | 'visitor'; ledger: Ledger } {
  const ledger: Ledger = stored?.day === ask.day ? structuredClone(stored) : { day: ask.day, used: 0, visitors: {}, open: {} }
  const mine = ledger.visitors[ask.visitor] ?? 0
  if (!(ask.minutes > 0)) return { ok: false, reason: 'day', ledger }
  if (ledger.used + ask.minutes > ask.perDay) return { ok: false, reason: 'day', ledger }
  if (mine + ask.minutes > ask.perDay * VISITOR_SHARE) return { ok: false, reason: 'visitor', ledger }
  ledger.used += ask.minutes
  ledger.visitors[ask.visitor] = mine + ask.minutes
  if (!ask.spent) ledger.open[ask.ticket] = { visitor: ask.visitor, minutes: ask.minutes, at: ask.at }
  return { ok: true, ledger }
}

/** Gives back what a finished session did not use, by the server's own clock. A ticket works once. */
export function settle(stored: Ledger | undefined, ticket: string, at: number): Ledger | undefined {
  const open = stored?.open[ticket]
  if (!stored || !open) return stored
  const ledger = structuredClone(stored)
  const spent = Math.min(open.minutes, Math.max(0, (at - open.at) / 60_000))
  ledger.used -= open.minutes - spent
  ledger.visitors[open.visitor] = (ledger.visitors[open.visitor] ?? 0) - (open.minutes - spent)
  delete ledger.open[ticket]
  return ledger
}
