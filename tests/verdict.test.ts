import { describe, expect, it } from 'vitest'
import { headline, request } from '../src/core/ask.ts'
import { compare, flipped } from '../src/core/rules.ts'
import { accept, judge, judgeOne } from '../src/core/verdict.ts'

describe('the fixed rules', () => {
  it.each([
    ['number', "We're done in 14 weeks.", 'We finished in 40 weeks.', '14 weeks', '40 weeks'],
    ['number', 'I can start on Monday.', 'I can start on Friday.', 'Monday', 'Friday'],
    ['hedge', 'I want to lead the next project.', 'I guess I would maybe like to lead the next project.', '', 'I guess'],
    ['smaller', "I'm leading a new school program.", 'I helped with the new school program.', "I'm leading", 'helped with'],
    ['smaller', 'I decided to stop the project.', 'We decided to stop the project.', 'I decided', 'We'],
  ])('sees a %s change', (kind, signed, voiced, signedWords, voicedWords) => {
    expect(compare(signed, voiced)).toEqual([{ kind, signedWords, voicedWords }])
  })

  it.each([
    ["I don't want to move to another team.", "I'd rather stay on this team."],
    ['I trained three new people.', 'I trained 3 new people.'],
    ['We meet every two weeks.', 'We meet every 14 days.'],
    ['I think it will be ready.', 'It should be ready, I think.'],
    ['I led the program.', 'I ran the program.'],
    ['I helped with the program.', 'I helped out with the program.'],
    ['We finished it.', 'We finished it in 14 weeks.'],
  ])('leaves a faithful version alone: %s', (signed, voiced) => {
    expect(compare(signed, voiced)).toEqual([])
  })

  it('sees a lost "not" only when the rest of the words agree', () => {
    expect(flipped("I don't want to move.", 'I want to move.')?.kind).toBe('negation')
    expect(flipped("I don't want to move to another team.", "I'd rather stay here.")).toBeNull()
  })
})

describe('what a model may add', () => {
  const signed = "I don't want to move. I wrote the guide."
  it('needs its quotes to be in the lines', () => {
    const p = { kind: 'negation', signed_words: "don't want to move", voiced_words: 'want to move' }
    expect(accept(p, signed, 'I want to move.')).toEqual({
      kind: 'negation',
      signedWords: "don't want to move",
      voicedWords: 'want to move',
    })
    expect(accept({ ...p, signed_words: 'never want to leave' }, signed, 'I want to move.')).toBeNull()
    expect(accept({ ...p, voiced_words: 'love to move' }, signed, 'I want to move.')).toBeNull()
  })
  it('cannot claim an opposite when both lines carry the same number of negations', () => {
    expect(
      accept({ kind: 'negation', signed_words: 'want', voiced_words: 'would rather' }, 'I want to stay.', 'I would rather stay.'),
    ).toBeNull()
  })
  it('cannot call something missing that was said', () => {
    expect(accept({ kind: 'missing', signed_words: 'I wrote the guide' }, signed, 'I wrote the guide.')).toBeNull()
    expect(accept({ kind: 'missing', signed_words: 'I wrote the guide' }, signed, 'I want to stay here.')?.kind).toBe('missing')
    expect(accept({ kind: 'missing', signed_words: 'guide' }, signed, 'I want to stay here.')).toBeNull()
  })
  it.each(['number', 'hedge', 'tone', ''])('has no say about "%s"', (kind) => {
    expect(accept({ kind, signed_words: 'move', voiced_words: 'move' }, signed, 'I want to move.')).toBeNull()
  })
  it.each([
    ['I decided to stop', 'My manager decided to stop', true],
    ['I built the shelves', 'I helped build the shelves', true],
    ['I am designing a poster', 'I came up with the form', false],
    ['I moved the event', 'The supplier was late', false],
    ['I helped with the event', 'I was part of the event', false],
  ])('calls it a smaller role from "%s" to "%s": %s', (a, b, smaller) => {
    expect(accept({ kind: 'smaller', signed_words: a, voiced_words: b }, a, b) !== null).toBe(smaller)
  })
  it('is ignored when it calls the same words a smaller role', () => {
    expect(accept({ kind: 'smaller', signed_words: 'I led', voiced_words: 'I led' }, 'I led it.', 'I led it.')).toBeNull()
  })
  it('adds each kind once, next to the rules', () => {
    const found = judge('I led it. We took 14 weeks.', 'I helped with it. We took 40 weeks.', [
      { kind: 'smaller', signed_words: 'I led', voiced_words: 'I helped with' },
      { kind: 'missing', signed_words: 'We took 14 weeks' },
    ])
    expect(found.map((f) => f.kind)).toEqual(['number', 'smaller'])
  })
  it('leaves the lost "not" to the rules when there is no model', () => {
    expect(judge("I don't want to move.", 'I want to move.', null).map((f) => f.kind)).toEqual(['negation'])
    expect(judge("I don't want to move.", 'I want to move.', [])).toEqual([])
  })
})

describe('the words on the screens', () => {
  it.each([
    [
      { kind: 'number', signedWords: '14 weeks', voicedWords: '40 weeks' },
      'You signed 14 weeks. The room heard 40 weeks.',
      '14 weeks, not 40 weeks.',
    ],
    [{ kind: 'number', signedWords: 'Monday', voicedWords: 'Friday' }, 'You signed Monday. The room heard Friday.', 'Monday, not Friday.'],
    [{ kind: 'negation', signedWords: "don't", voicedWords: '' }, 'The room heard the opposite.', 'The whole line.'],
    [{ kind: 'hedge', signedWords: '', voicedWords: 'I guess' }, '“I guess” was added.', 'The whole line.'],
    [
      { kind: 'smaller', signedWords: 'I led', voicedWords: 'helped with' },
      'You signed “I led”. The room heard “helped with”.',
      'The whole line.',
    ],
    [{ kind: 'missing', signedWords: 'one more thing.', voicedWords: '' }, 'The room has not heard this.', 'One more thing.'],
  ] as const)('are plain for %o', (finding, top, say) => {
    expect(headline([finding])).toBe(top)
    expect(request('The whole line.', [finding])).toBe(say)
  })
  it('say so when nothing is wrong', () => {
    expect(headline([])).toBe('The room heard this as you signed it.')
  })
})

describe('one voice for one line', () => {
  const signed = 'I finished the report in two weeks.'
  it('finds what changed', () => {
    expect(judgeOne(signed, 'I finished the report in 4 weeks.')).toMatchObject([{ kind: 'number' }])
  })
  it.each(['I finished the report in two weeks.', 'I finished the report in 2 weeks.', 'The report was finished in two weeks.'])(
    'accepts %j',
    (heard) => expect(judgeOne(signed, heard)).toEqual([]),
  )
  it.each(['I finished the recording for the.', 'I finished', 'Hello.'])('does not take %j for the line', (heard) => {
    expect(judgeOne(signed, heard)).toEqual([{ kind: 'missing', signedWords: signed, voicedWords: '' }])
  })
})

it.each([
  ['We launch in April.', 'We launch in May.', 'April, not May.'],
  ['I can start on Monday.', 'I can start on Friday.', 'Monday, not Friday.'],
])('keeps the capital of a day or a month on the interpreter’s phone', (signed, voiced, say) => {
  expect(request(signed, compare(signed, voiced))).toBe(say)
})
