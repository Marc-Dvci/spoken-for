import { describe, expect, it } from 'vitest'
import type { Segment } from '../src/live/events.ts'
import { sentences } from '../src/live/sentences.ts'

const seg = (start: number, end: number, text: string): Segment => ({ id: `seg_${start}`, start, end, text, status: 'final' })
const texts = (s: Segment[], flush = false) => sentences(s, flush).map((x) => x.text)

describe('sentences from locked segments', () => {
  it('joins one cut in the middle, and splits a segment that holds two', () => {
    const out = sentences([seg(4, 7, "I'm leading a new"), seg(7, 13, 'school program this year. We finished in 14 weeks.')], false)
    expect(out.map((s) => s.text)).toEqual(["I'm leading a new school program this year.", 'We finished in 14 weeks.'])
    expect(out[0]).toMatchObject({ start: 4, segment: 'seg_4' })
    expect(out[0]!.end).toBeGreaterThan(9)
    expect(out[1]!.start).toBeCloseTo(out[0]!.end)
    expect(out[1]!.end).toBeCloseTo(13)
  })
  it('does not end a sentence at a title', () => {
    expect(texts([seg(0, 5, 'I spoke with Dr. Patel. Mrs. Lee was there.')])).toEqual(['I spoke with Dr. Patel.', 'Mrs. Lee was there.'])
  })
  it('holds an unfinished sentence back until it is told to let go', () => {
    expect(texts([seg(0, 3, 'I trained three')])).toEqual([])
    expect(texts([seg(0, 3, 'I trained three')], true)).toEqual(['I trained three'])
  })
  it('closes an unfinished piece when the next one starts a sentence', () => {
    expect(texts([seg(0, 3, 'I trained three people'), seg(3, 6, 'It went well.')])).toEqual(['I trained three people', 'It went well.'])
  })
  it('does not cut at a decimal point or inside an amount', () => {
    expect(texts([seg(0, 3, 'It cost $3.5 million in all.')])).toEqual(['It cost $3.5 million in all.'])
    expect(texts([seg(0, 3, 'We start at 10 a.m. on Monday.')])).toEqual(['We start at 10 a.m. on Monday.'])
  })
  it('keeps questions and ignores empty segments', () => {
    expect(texts([seg(0, 3, 'Can I lead it? I would like to!'), seg(3, 4, ' ')])).toEqual(['Can I lead it?', 'I would like to!'])
  })
})
