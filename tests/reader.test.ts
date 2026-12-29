import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Segment, Stamped } from '../src/live/events.ts'
import { readAll } from '../src/live/items.ts'
import { HEARING_DELAY, NOTICING_DELAY, Reader } from '../src/live/reader.ts'

const seg = (start: number, end: number, text: string, status?: Segment['status']): Segment => ({
  id: `seg_${start}`,
  start,
  end,
  text,
  status,
})
const delta = (t: number, ...segments: Segment[]): Stamped => ({ t, type: 'slr.transcript.delta', item_id: 'i', text: '', segments })
const spoken = (t: number, id: string, start: number, end: number, text: string): Stamped => ({
  t,
  type: 'asr.transcript.done',
  item_id: id,
  text,
  segments: [seg(start, end, text)],
})
const read = (...events: Stamped[]) => events.reduce((r, e) => (r.take(e), r), new Reader()).reading

describe('the reader', () => {
  it('never shows a line before IRIS 5 has locked it', () => {
    const r = read(
      { t: 0, type: 'slr.started' },
      delta(5, seg(0, 4, "I've been a teacher for 20 years.", 'finalizing')),
      delta(5.5, seg(0, 4, 'I led the program.', 'tentative')),
    )
    expect(r.signed).toEqual([])
  })

  it('keeps a locked line, on the clock of the call', () => {
    const r = read({ t: 2, type: 'slr.started' }, delta(9, seg(0, 4, 'I led the program.', 'final')))
    expect(r.signed).toMatchObject([{ start: 2, end: 6, text: 'I led the program.', segment: 'seg_0' }])
  })

  it('drops the sentence IRIS 5 makes up from a scrap of movement', () => {
    const r = read(
      { t: 0, type: 'slr.started' },
      { t: 3, type: 'slr.transcript.done', item_id: 'i', text: 'x', segments: [seg(0.3, 0.8, 'The new law will make it easier.')] },
    )
    expect(r.signed).toEqual([])
  })

  it('dates a line from the moment the hands came up', () => {
    const r = read(
      { t: 0, type: 'slr.started' },
      { t: 7, type: 'sign_activity_detection.activity', state: 'signing' },
      delta(14, seg(0, 9, 'I led the program.', 'final')),
    )
    expect(r.signed[0]?.start).toBeCloseTo(7 - NOTICING_DELAY)
  })

  it('puts speech on the same clock, from how long its text takes to arrive', () => {
    const r = read(spoken(12 + HEARING_DELAY, 'a', 1, 2, 'Good.'), spoken(15.4 + HEARING_DELAY, 'b', 4, 5, 'And next year?'))
    expect(r.heard[0]).toMatchObject({ start: 11, end: 12 })
    expect(r.heard[1]).toMatchObject({ start: 14, end: 15 })
  })

  it('shows words while they are being spoken and clears them after', () => {
    const during = read({ t: 1, type: 'asr.transcript.delta', item_id: 'a', text: 'I helped', segments: [] })
    expect(during.hearing).toBe('I helped')
    expect(
      read({ t: 1, type: 'asr.transcript.delta', item_id: 'a', text: 'I helped', segments: [] }, spoken(3, 'a', 0, 2, 'I helped.')).hearing,
    ).toBe('')
  })

  it('keeps the lines of an earlier stretch when recognition starts again', () => {
    const r = read(
      { t: 0, type: 'slr.started' },
      delta(6, seg(0, 4, 'One.', 'final')),
      { t: 10, type: 'slr.started' },
      delta(16, seg(0, 4, 'Two.', 'final')),
    )
    expect(r.signed.map((s) => [s.text, s.start])).toEqual([
      ['One.', 0],
      ['Two.', 10],
    ])
    expect(new Set(r.signed.map((s) => s.id)).size).toBe(2)
  })

  it('ends on a fatal error and goes on after any other', () => {
    expect(read({ t: 1, type: 'error', error: { code: 'invalid_event', message: '' }, fatal: false }).ended).toBeNull()
    expect(read({ t: 1, type: 'error', error: { code: 'quota_exceeded', message: '' }, fatal: true }).ended).toBe('quota_exceeded')
  })
})

describe('the recorded example call', () => {
  const raw = JSON.parse(readFileSync('eval/recorded/example-events.json', 'utf8')) as { scene: Stamped[] }
  const items = readAll(raw.scene)
  it('gives the six signed lines, dated near where they were signed', () => {
    const signed = items.flatMap((i) => (i.kind === 'signed' ? [i.line] : []))
    expect(signed).toHaveLength(6)
    ;[4.5, 9.5, 14, 23, 28, 34].forEach((at, n) => expect(Math.abs(signed[n]!.start - at)).toBeLessThan(1.3))
  })
  it('hears both people in the room', () => {
    const heard = items.flatMap((i) => (i.kind === 'heard' ? [i.line.text] : []))
    expect(heard).toContain('We finished in 40 weeks.')
    expect(heard).toContain('And what about next year?')
  })
})
