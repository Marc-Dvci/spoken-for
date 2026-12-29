import { describe, expect, it } from 'vitest'
import { reserve, settle, VISITOR_SHARE, type Ask } from '../../worker/budget.ts'

const ask = (over: Partial<Ask> = {}): Ask => ({ day: '2026-12-30', visitor: 'a', minutes: 6, perDay: 60, ticket: 't1', at: 0, ...over })

describe('the daily budget', () => {
  it('refuses the session that would pass the day limit, and not the one that reaches it', () => {
    const stored = { day: '2026-12-30', used: 54, visitors: {}, open: {} }
    expect(reserve(stored, ask())).toMatchObject({ ok: true, ledger: { used: 60 } })
    expect(reserve(stored, ask({ minutes: 6.1 }))).toMatchObject({ ok: false, reason: 'day', ledger: { used: 54 } })
  })
  it('keeps some of the day for other visitors', () => {
    const stored = { day: '2026-12-30', used: 40, visitors: { a: 60 * VISITOR_SHARE - 5 }, open: {} }
    expect(reserve(stored, ask())).toMatchObject({ ok: false, reason: 'visitor' })
    expect(reserve(stored, ask({ visitor: 'b' })).ok).toBe(true)
  })
  it.each([NaN, 0, -5, Infinity])('never hands out %d minutes', (minutes) => {
    const { ok, ledger } = reserve(undefined, ask({ minutes }))
    expect([ok, ledger.used]).toEqual([false, 0])
  })
  it('starts again the next day', () => {
    expect(reserve({ day: '2026-12-29', used: 60, visitors: { a: 60 }, open: {} }, ask()).ledger).toMatchObject({
      day: '2026-12-30',
      used: 6,
    })
  })
  it('keeps no ticket for minutes that are spent at once', () => {
    const { ledger } = reserve(undefined, ask({ minutes: 0.1, spent: true }))
    expect([ledger.used, ledger.open]).toEqual([0.1, {}])
  })
  it('gives back unused minutes, once', () => {
    const { ledger } = reserve(undefined, ask())
    const after = settle(ledger, 't1', 90_000)
    expect(after).toMatchObject({ used: 1.5, visitors: { a: 1.5 }, open: {} })
    expect(settle(after, 't1', 90_000)).toBe(after)
  })
  it('never gives back more than was taken, nor charges more', () => {
    const { ledger } = reserve(undefined, ask({ at: 1000 }))
    expect(settle(ledger, 't1', 0)?.used).toBe(0)
    expect(settle(ledger, 't1', 9e9)?.used).toBe(6)
    expect(settle(undefined, 't1', 0)).toBeUndefined()
    expect(settle(ledger, 'other', 0)).toBe(ledger)
  })
})
