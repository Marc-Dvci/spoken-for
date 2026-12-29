import { describe, expect, it } from 'vitest'
import { FEWEST_PICTURES, PictureRate, picturesSent } from '../src/live/picture-rate.ts'

/** Feeds one check a second at the given rates and returns what the page would say after each. */
const watch = (rates: number[]): boolean[] => {
  const rate = new PictureRate()
  let frames = 0
  rate.take({ at: 0, frames })
  return rates.map((r, i) => rate.take({ at: i + 1, frames: (frames += r) }))
}

describe('too few pictures', () => {
  it('says nothing at the full rate, or exactly at the limit', () => {
    expect(watch([30, 30, 29, 30])).toEqual([false, false, false, false])
    expect(watch([FEWEST_PICTURES, FEWEST_PICTURES, FEWEST_PICTURES, FEWEST_PICTURES])).not.toContain(true)
  })
  it('ignores one or two slow seconds', () => {
    expect(watch([30, 4, 4, 30, 4, 4, 30])).not.toContain(true)
  })
  it('speaks up after three slow seconds in a row, and stops after three good ones', () => {
    expect(watch([8, 8, 8, 30, 30, 30])).toEqual([false, false, true, true, true, false])
  })
  it('ignores a check that comes back out of order', () => {
    const rate = new PictureRate()
    rate.take({ at: 5, frames: 150 })
    expect(rate.take({ at: 5, frames: 150 })).toBe(false)
  })
})

describe('the browser’s statistics', () => {
  const pc = (reports: object[]) =>
    ({ getStats: async () => new Map(reports.map((r, i) => [String(i), r])) }) as unknown as RTCPeerConnection
  it('counts the pictures sent, never the sound or the pictures received', async () => {
    expect(
      await picturesSent(
        pc([
          { type: 'outbound-rtp', kind: 'audio' },
          { type: 'inbound-rtp', kind: 'video', framesSent: 9 },
          { type: 'outbound-rtp', kind: 'video', framesSent: 240 },
        ]),
      ),
    ).toBe(240)
  })
  it('has no figure before the first picture', async () => {
    expect(await picturesSent(pc([]))).toBeNull()
    expect(await picturesSent(pc([{ type: 'outbound-rtp', kind: 'video' }]))).toBeNull()
  })
})
