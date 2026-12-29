import { describe, expect, it } from 'vitest'
import type { Answer } from '../src/core/prompt.ts'
import { report } from '../src/core/report.ts'
import { expire, heardFor, LONGEST_LAG, LONGEST_SENTENCE, questions, start, step, type Event, type Meeting } from '../src/core/session.ts'

const none = new Set<string>()
const sign = (id: string, at: number, text: string) => ({ id, start: at, end: at + 3, text })
const hear = (id: string, at: number, text: string): Event => ({ type: 'heard', line: { id, start: at, end: at + 2, text } })
const run = (...events: Event[]): Meeting => events.reduce(step, start())
const answer = (id: string, key: string, a: Partial<Answer> | null): Event => ({
  type: 'answer',
  id,
  key,
  answer: a && { voiced: [], differences: [], ...a },
})

const led = sign('s1', 4, 'I led the school program.')

describe('a meeting', () => {
  it('asks about a signed line once a voice could be saying it', () => {
    const quiet = run({ type: 'signed', lines: [led] })
    expect(questions(quiet, none)).toEqual([])
    const m = step(quiet, hear('v1', 5.5, 'I led the school program.'))
    expect(questions(m, none)).toMatchObject([{ id: 's1', key: 'v1', signed: led.text }])
    expect(questions(m, new Set(['s1:v1']))).toEqual([])
  })

  it('does not offer speech from long before or long after the line', () => {
    const m = run(
      { type: 'signed', lines: [led] },
      hear('v0', 1, 'Tell me about your year.'),
      hear('v9', 7 + LONGEST_LAG + 1, 'Something else.'),
    )
    expect(questions(m, none)).toEqual([])
  })

  it('settles a line the room heard as signed', () => {
    const m = run({ type: 'signed', lines: [led] }, hear('v1', 5.5, 'I ran the school program.'), answer('s1', 'v1', { voiced: ['v1'] }))
    expect(m.lines[0]).toMatchObject({ status: 'same', voiced: ['v1'], findings: [] })
    expect(questions(m, none)).toEqual([])
  })

  it('marks a line that came out smaller, then clears it when it is said again', () => {
    let m = run(
      { type: 'signed', lines: [led] },
      hear('v1', 5.5, 'I helped with the school program.'),
      answer('s1', 'v1', { voiced: ['v1'] }),
    )
    expect(m.lines[0]).toMatchObject({ status: 'check', findings: [{ kind: 'smaller' }] })
    m = step(m, hear('v2', 20, 'Sorry, I led the school program.'))
    expect(questions(m, none)).toEqual([])
    m = step(m, { type: 'ask', id: 's1' })
    expect(questions(m, none)).toMatchObject([{ id: 's1', key: 'v2' }])
    m = step(m, answer('s1', 'v2', { voiced: ['v2'] }))
    expect(m.lines[0]).toMatchObject({ status: 'fixed', fixedBy: ['v2'] })
    expect(heardFor(m, m.lines[0]!)).toBe('Sorry, I led the school program.')
  })

  it('accepts a correction in the words people use for one, with or without a model', () => {
    const m = run(
      { type: 'signed', lines: [sign('s1', 4, "We're done in 14 weeks.")] },
      hear('v1', 5.5, 'We finished in 40 weeks.'),
      answer('s1', 'v1', { voiced: ['v1'] }),
      { type: 'ask', id: 's1' },
      hear('v2', 20, 'That was 14 weeks, not 40.'),
    )
    expect(step(m, answer('s1', 'v2', null)).lines[0]?.status).toBe('fixed')
    expect(step(m, answer('s1', 'v2', { voiced: ['v2'] })).lines[0]?.status).toBe('fixed')
  })

  it('keeps a line open when the second try is still different', () => {
    const m = run(
      { type: 'signed', lines: [led] },
      hear('v1', 5.5, 'I helped with the school program.'),
      answer('s1', 'v1', { voiced: ['v1'] }),
      { type: 'ask', id: 's1' },
      hear('v2', 20, 'I worked on the school program.'),
      answer('s1', 'v2', { voiced: ['v2'] }),
    )
    expect(m.lines[0]?.status).toBe('check')
  })

  it('calls a line unsaid only after the longest lag, with no answer pending', () => {
    const m = run({ type: 'signed', lines: [led] })
    expect(expire(m, 7 + LONGEST_LAG - 0.1, none)).toBe(m)
    expect(expire(m, 7 + LONGEST_LAG, new Set(['s1']))).toBe(m)
    const late = expire(m, 7 + LONGEST_LAG, none)
    expect(late.lines[0]).toMatchObject({ status: 'unsaid', findings: [{ kind: 'missing', signedWords: led.text }] })
  })

  it('waits longer while somebody is speaking, but not for ever', () => {
    const m = run({ type: 'signed', lines: [led] }, { type: 'speaking', now: true })
    const longest = 7 + LONGEST_LAG + LONGEST_SENTENCE
    expect(expire(m, longest - 0.1, none)).toBe(m)
    expect(expire(m, longest, none).lines[0]?.status).toBe('unsaid')
  })

  it('matches by words when the model does not answer', () => {
    const m = run(
      { type: 'signed', lines: [led] },
      hear('v0', 4, 'And how was that?'),
      hear('v1', 5.5, 'I led the school program.'),
      answer('s1', 'v0|v1', null),
    )
    expect(m.lines[0]).toMatchObject({ status: 'same', voiced: ['v1'] })
  })

  it('leaves a line waiting when no heard line belongs to it', () => {
    const m = run({ type: 'signed', lines: [led] }, hear('v1', 5.5, 'Good. And next year?'), answer('s1', 'v1', { voiced: [] }))
    expect(m.lines[0]?.status).toBe('waiting')
  })

  it('does not give one heard line to two signed lines', () => {
    const next = sign('s2', 8, 'I trained three people.')
    const m = run(
      { type: 'signed', lines: [led, next] },
      hear('v1', 5.5, 'I led the school program.'),
      answer('s1', 'v1', { voiced: ['v1'] }),
      hear('v2', 9, 'I trained 3 people.'),
    )
    expect(questions(m, none)).toMatchObject([{ id: 's2', key: 'v2' }])
  })

  it('keeps earlier lines when recognition starts a new stretch', () => {
    const m = run({ type: 'signed', lines: [led] }, { type: 'signed', lines: [sign('s2', 30, 'One more thing.')] })
    expect(m.lines.map((l) => l.signed.id)).toEqual(['s1', 's2'])
  })

  it('lets the signer clear a line, or write what they signed', () => {
    const wrong = run(
      { type: 'signed', lines: [sign('s1', 4, 'We finished in 14 weeks.')] },
      hear('v1', 5.5, 'We finished in 40 weeks.'),
      answer('s1', 'v1', { voiced: ['v1'] }),
    )
    expect(wrong.lines[0]?.status).toBe('check')
    expect(step(wrong, { type: 'dismiss', id: 's1' }).lines[0]).toMatchObject({ status: 'fine', findings: [] })
    expect(step(wrong, { type: 'correct', id: 's1', text: 'We finished in 40 weeks.' }).lines[0]).toMatchObject({
      status: 'same',
      findings: [],
    })
    expect(step(wrong, { type: 'correct', id: 's1', text: 'We finished in 4 weeks.' }).lines[0]?.status).toBe('check')
  })
})

describe('a line that is settled', () => {
  const asked = run(
    { type: 'signed', lines: [sign('s1', 4, 'We finished in 14 weeks.')] },
    hear('v1', 5.5, 'We finished in 40 weeks.'),
    answer('s1', 'v1', { voiced: ['v1'] }),
    { type: 'ask', id: 's1' },
    hear('v2', 20, 'Sorry, 14 weeks.'),
    hear('v3', 23, 'Then 3 weeks of tests.'),
  )
  it('stays fixed when a slower answer comes in', () => {
    const fixed = step(asked, answer('s1', 'v2', { voiced: ['v2'] }))
    expect(fixed.lines[0]?.status).toBe('fixed')
    expect(step(fixed, answer('s1', 'v2|v3', { voiced: ['v3'] })).lines[0]).toMatchObject({ status: 'fixed', fixedBy: ['v2'] })
  })
  it('stays closed once the signer has let it go', () => {
    const fine = step(asked, { type: 'dismiss', id: 's1' })
    expect(step(fine, answer('s1', 'v2|v3', { voiced: ['v3'] })).lines[0]?.status).toBe('fine')
    expect(questions(fine, none)).toEqual([])
  })
})

it('reads the heard lines again when the signer writes what a misread line said', () => {
  const misread = expire(
    run({ type: 'signed', lines: [sign('s1', 4, 'The kitchen is purple.')] }, hear('v1', 5.5, 'I led the school program.')),
    60,
    none,
  )
  expect(misread.lines[0]?.status).toBe('unsaid')
  const corrected = step(misread, { type: 'correct', id: 's1', text: led.text })
  expect(questions(corrected, none)).toMatchObject([{ id: 's1', key: 'v1', signed: led.text }])
  expect(step(corrected, answer('s1', 'v1', { voiced: ['v1'] })).lines[0]).toMatchObject({ status: 'same', voiced: ['v1'] })
  expect(expire(corrected, 60, none).lines[0]).toMatchObject({ status: 'unsaid', findings: [{ kind: 'missing', signedWords: led.text }] })
})

describe('the text to go over together', () => {
  it('says which lines the signer let go', () => {
    const unsaid = expire(run({ type: 'signed', lines: [led] }), 60, none)
    const text = report(step(unsaid, { type: 'dismiss', id: 's1' }), 'Dana', new Date('2026-12-30T10:00:00Z'))
    expect(text).toContain('Heard:  nothing\n       The signer let this one go.')
  })
  it('puts every line beside what the room heard', () => {
    const m = expire(
      run(
        { type: 'signed', lines: [led, sign('s2', 70, 'I asked for a raise.')] },
        hear('v1', 5.5, 'I helped with the school program.'),
        answer('s1', 'v1', { voiced: ['v1'] }),
      ),
      200,
      none,
    )
    expect(report(m, 'Dana', new Date('2026-12-30T10:00:00Z'))).toBe(
      [
        'Spoken For, 2026-12-30',
        'What the room heard for Dana',
        '',
        '0:04  Signed: I led the school program.',
        '       Heard:  I helped with the school program.',
        '       You signed “I led”. The room heard “helped with”.',
        '1:10  Signed: I asked for a raise.',
        '       Heard:  nothing',
        '       The room has not heard this.',
        '',
      ].join('\n'),
    )
  })
})
