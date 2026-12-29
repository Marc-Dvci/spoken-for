import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hedges, negations, otherSubject, overlap, ownWork, quantities, reduced, sameQuantity, saysI } from '../src/core/words.ts'

const values = (s: string) => quantities(s).map((q) => q.value + q.unit)

describe('quantities', () => {
  it.each([
    ['We finished in fourteen weeks.', ['98day']],
    ['We finished in 14 weeks.', ['98day']],
    ['It cost $40,000.', ['40000']],
    ['It cost forty thousand dollars.', ['40000']],
    ['I asked for a 5% raise.', ['5%']],
    ['I asked for a five percent raise.', ['5%']],
    ['Half of them came.', ['50%']],
    ['A hundred and twenty people came.', ['120']],
    ['It took a year and a half.', ['18month']],
    ['It took two and a half years.', ['30month']],
    ['We need a dozen chairs.', ['12']],
    ['Meet me at 3:30.', ['3:30']],
    ['It starts at 10:00.', ['10']],
    ['It is on the third floor.', ['3#']],
    ['See you on Tuesday.', ['tuesday']],
    ['We open in March.', ['march']],
    ['It takes one week.', ['7day']],
  ])('reads %s', (sentence, expected) => {
    expect(values(sentence)).toEqual(expected)
  })

  it.each([
    'I want to lead the next one.',
    'One of them called.',
    'We march in line.',
    'It may rain.',
    'That was the first time.',
    'Wait a second.',
    '',
  ])('finds no quantity in "%s"', (sentence) => {
    expect(values(sentence)).toEqual([])
  })

  it.each([
    ['two weeks', '14 days', true],
    ['two weeks', 'two months', false],
    ['fourteen weeks', '14', true],
    ['fourteen', 'forty', false],
    ['an hour and a half', '90 minutes', true],
    ['5%', 'five', true],
    ['Monday', 'Friday', false],
    ['Monday', '1', false],
  ])('compares %s with %s', (a, b, same) => {
    expect(sameQuantity(quantities(a)[0]!, quantities(b)[0]!)).toBe(same)
  })

  it('reads any whole number back from its digits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 9_999_999 }),
        (n) => values(`We counted ${n.toLocaleString('en-US')} boxes`).join() === String(n),
      ),
    )
  })

  it('returns words that stand in the sentence at the place it gives', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom('I', 'have', 'forty', 'two', '14', 'weeks', 'half', 'Monday', 'and', 'a', 'hundred', 'five', 'percent', 'third'),
        ),
        (words) => {
          const s = words.join(' ')
          return quantities(s).every((q) => s.slice(q.index, q.index + q.text.length) === q.text)
        },
      ),
    )
  })
})

describe('negations', () => {
  it.each([
    ["I don't want to move.", 1],
    ['I don’t want to move.', 1],
    ['I do not want to move.', 1],
    ['I have never been late.', 1],
    ['Nobody told me.', 1],
    ['I want to move.', 0],
    ['No, I finished it.', 0],
    ['That was 14 weeks, not 40.', 0],
    ['It is ready, but I do not like it.', 1],
    ['I know the notes.', 0],
  ])('counts %s', (sentence, n) => {
    expect(negations(sentence)).toHaveLength(n)
  })
})

describe('hedges', () => {
  it.each([
    ['I guess I led it.', 'I guess'],
    ['Maybe we can start.', 'Maybe'],
    ['It was sort of hard.', 'sort of'],
    ['I think it is ready.', 'I think'],
    ['It was a bit late.', 'a bit'],
  ])('hears the softening in %s', (sentence, words) => {
    expect(hedges(sentence)[0]?.text).toBe(words)
  })
  it.each(['I think about it daily.', 'What kind of work is it?', 'I need a bit more time.', 'I led it.'])(
    'hears none in %s',
    (sentence) => {
      expect(hedges(sentence)).toEqual([])
    },
  )
})

describe('who did what', () => {
  it.each([
    ["I'm leading a new program.", "I'm leading"],
    ['I led the program.', 'I led'],
    ['I also wrote the guide.', 'I also wrote'],
    ['I decided to stop.', 'I decided'],
  ])('finds own work in %s', (sentence, words) => {
    expect(ownWork(sentence)?.text).toBe(words)
  })
  it('finds none when somebody else is the subject', () => {
    expect(ownWork('She led the program.')).toBeNull()
    expect(ownWork('I like the leader.')).toBeNull()
  })
  it('finds the phrases that shrink a role', () => {
    expect(reduced('I helped with the program.')[0]?.text).toBe('helped with')
    expect(reduced('I was part of the team.')[0]?.text).toBe('was part of')
    expect(reduced('I led the program.')).toEqual([])
  })
  it('knows whose claim it is', () => {
    expect(saysI("I'd rather stay")).toBe(true)
    expect(saysI('We decided')).toBe(false)
    expect(otherSubject('We decided')?.text).toBe('We')
    expect(otherSubject('I decided')).toBeNull()
  })
})

describe('overlap', () => {
  it('is 1 for the same words in another order and 0 for unrelated ones', () => {
    expect(overlap('I finished the report', 'The report is finished')).toBe(1)
    expect(overlap('I finished the report', 'Where are you from?')).toBe(0)
    expect(overlap('', 'anything')).toBe(0)
  })
  it('stays between 0 and 1', () => {
    fc.assert(fc.property(fc.lorem(), fc.lorem(), (a, b) => overlap(a, b) >= 0 && overlap(a, b) <= 1))
  })
})
