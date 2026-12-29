import { describe, expect, it } from 'vitest'
import { twist } from '../src/core/twist.ts'
import { judge } from '../src/core/verdict.ts'

const SENTENCES = [
  'We finished in fourteen weeks.',
  'I finished the report in two weeks.',
  "I don't want to move to another team.",
  'I do not want to move to another team.',
  "I can't come on Friday.",
  'She is not ready.',
  'I led the project.',
  'I planned the summer camp for the children.',
  'It cost $40,000.',
  'I asked for a 5% raise.',
  'I like the new office.',
  'My sister works at the library.',
]

describe('the changed sentence on the solo page', () => {
  it.each(SENTENCES)('differs from "%s" in a way the rules then find', (sentence) => {
    const t = twist(sentence, () => 0.9)
    expect(t.text).not.toBe(sentence)
    expect(judge(sentence, t.text, null).map((f) => f.kind)).toContain(t.kind)
  })
  it('is sometimes not changed at all', () => {
    expect(twist('I led the project.', () => 0.1)).toEqual({ text: 'I led the project.', kind: null })
  })
  it('turns numbers into the ones they are confused with by ear', () => {
    expect(twist('It took 14 weeks.', () => 0.9).text).toBe('It took 40 weeks.')
    expect(twist('It took 50 weeks.', () => 0.9).text).toBe('It took 15 weeks.')
    expect(twist('It cost $40,000.', () => 0.9).text).toBe('It cost $80,000.')
  })
})
