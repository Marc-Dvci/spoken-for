export type Ledger = { day: string; used: number; visitors: Record<string, number> }
export type Ask = { day: string; visitor: string; minutes: number; perDay: number }

/** One visitor can use at most this share of a day's minutes. */
export const VISITOR_SHARE = 0.4

/** Decides whether a session fits in what is left of the day. A new day starts from zero. */
export function allow(stored: Ledger | undefined, ask: Ask): { ok: boolean; reason?: 'day' | 'visitor'; ledger: Ledger } {
  const ledger: Ledger = stored?.day === ask.day ? structuredClone(stored) : { day: ask.day, used: 0, visitors: {} }
  const mine = ledger.visitors[ask.visitor] ?? 0
  if (ledger.used + ask.minutes > ask.perDay) return { ok: false, reason: 'day', ledger }
  if (mine + ask.minutes > ask.perDay * VISITOR_SHARE) return { ok: false, reason: 'visitor', ledger }
  ledger.used += ask.minutes
  ledger.visitors[ask.visitor] = mine + ask.minutes
  return { ok: true, ledger }
}
