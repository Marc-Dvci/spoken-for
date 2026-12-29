import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hedge } from '../../worker/hedge.ts'

const never = () => new Promise<string>(() => undefined)

describe('asking twice', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('asks once when the first answer is quick', async () => {
    const ask = vi.fn(async () => 'first')
    const answer = hedge(ask, [1200, 3000], 8000)
    await vi.advanceTimersByTimeAsync(10)
    expect(await answer).toBe('first')
    await vi.advanceTimersByTimeAsync(9000)
    expect(ask).toHaveBeenCalledTimes(1)
  })
  it('takes the second answer when the first hangs, and stops the first', async () => {
    const signals: AbortSignal[] = []
    const ask = vi.fn((s: AbortSignal) => (signals.push(s), signals.length === 1 ? never() : Promise.resolve('second')))
    const answer = hedge(ask, [1200, 3000], 8000)
    await vi.advanceTimersByTimeAsync(1300)
    expect(await answer).toBe('second')
    expect(signals[0]!.aborted).toBe(true)
  })
  it('survives a refused first try', async () => {
    let n = 0
    const answer = hedge(async () => (n++ ? 'ok' : Promise.reject(new Error('500'))), [1200], 8000)
    await vi.advanceTimersByTimeAsync(1300)
    expect(await answer).toBe('ok')
  })
  it('gives up at the limit', async () => {
    const answer = hedge(never, [1200], 5000).catch(() => 'gave up')
    await vi.advanceTimersByTimeAsync(5001)
    expect(await answer).toBe('gave up')
  })
})
