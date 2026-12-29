import { describe, expect, it } from 'vitest'
import { score } from '../eval/score.ts'
import { answers, items } from '../eval/set.ts'

/** The figures in the README and in docs/evaluation.md. A change of rule or prompt that moves one of them has to change it here too. */
describe('the held-out sentences, on recorded readings', () => {
  it('48 sentences give 96 faithful versions and 81 altered ones', () => {
    const held = items().filter((i) => i.set === 'held-out')
    expect(new Set(held.map((i) => i.id.split('/')[0])).size).toBe(48)
    expect([held.filter((i) => !i.kind).length, held.filter((i) => i.kind).length]).toEqual([96, 81])
  })
  it('rules and model catch 72 of 81 changes and flag 11 of 96 faithful versions', () => {
    expect(score('held-out', true)).toEqual({
      caught: { number: [15, 15], negation: [18, 18], hedge: [14, 16], smaller: [11, 15], missing: [14, 17] },
      all: [72, 81],
      false: [11, 96],
    })
  })
  it('no changed number, day or "not" gets through, and 157 of all 177 versions are judged right', () => {
    const { caught, all, false: flagged } = score('held-out', true)
    const sure = [caught.number!, caught.negation!]
    expect(sure.map(([n, of]) => of - n)).toEqual([0, 0])
    expect(sure.reduce((n, [, of]) => n + of, 0)).toBe(33)
    expect([all[0] + flagged[1] - flagged[0], all[1] + flagged[1]]).toEqual([157, 177])
  })
  it('the rules alone catch 57 of 81 and flag 14 of 96', () => {
    expect(score('held-out', false)).toMatchObject({ all: [57, 81], false: [14, 96] })
  })
  it('has a recorded answer from the model for every item', () => {
    const kept = answers()
    expect(items().filter((i) => !(i.id in kept))).toEqual([])
  })
})
