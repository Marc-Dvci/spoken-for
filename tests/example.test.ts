import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { expire, heardFor, questions, start, step, type Meeting } from '../src/core/session.ts'
import { questionKey, quietFrom, shift, type Item, type Scene } from '../src/core/timeline.ts'
import type { Stamped } from '../src/live/events.ts'
import { readAll } from '../src/live/items.ts'

const scene = JSON.parse(readFileSync('public/example/scene.json', 'utf8')) as Scene
const recording = JSON.parse(readFileSync('eval/recorded/example-events.json', 'utf8')) as { scene: Stamped[] }

/** Runs items through the meeting engine second by second, the way the page does. */
function follow(items: Item[], from: Meeting = start(), until = scene.seconds + 12, asked = new Set<string>()): Meeting {
  let m = from
  for (let t = 0; t <= until; t += 0.25) {
    for (const i of items.filter((x) => x.t > t - 0.25 && x.t <= t)) {
      if (i.kind === 'signed') m = step(m, { type: 'signed', lines: [i.line] })
      if (i.kind === 'heard') m = step(m, { type: 'heard', line: i.line })
      if (i.kind === 'hearing') m = step(m, { type: 'speaking', now: i.text !== '' })
    }
    for (const q of questions(m, asked)) {
      asked.add(`${q.id}:${q.key}`)
      m = step(m, { type: 'answer', id: q.id, key: q.key, answer: scene.answers[questionKey(q)] ?? null })
    }
    m = expire(m, t, new Set())
  }
  return m
}

describe('the recorded call the site opens on', () => {
  const m = follow(scene.items)
  it('is what the reader makes of the raw events, line for line', () => {
    const words = (items: Item[]) => items.flatMap((i) => (i.kind === 'signed' || i.kind === 'heard' ? [`${i.kind}: ${i.line.text}`] : []))
    expect(words(scene.items)).toEqual(words(readAll(recording.scene).filter((i) => i.t <= scene.seconds)))
  })
  it('gets the right verdict on each of its six lines', () => {
    expect(m.lines.map((l) => [l.status, l.findings[0]?.kind ?? null])).toEqual([
      ['check', 'smaller'],
      ['check', 'number'],
      ['same', null],
      ['check', 'hedge'],
      ['same', null],
      ['unsaid', 'missing'],
    ])
  })
  it('clears every open line once its correction is heard', () => {
    let after = m
    for (const line of m.lines.filter((l) => l.status === 'check' || l.status === 'unsaid')) {
      const c = scene.corrections[line.signed.id]!
      after = step(after, { type: 'ask', id: line.signed.id })
      after = follow(
        c.items.map((i) => shift(i, (t) => t + 70)),
        after,
        90,
      )
      expect(after.lines.find((l) => l.signed.id === line.signed.id)!.status, line.signed.text).toBe('fixed')
    }
    expect(after.lines.every((l) => l.status === 'fixed' || l.status === 'same')).toBe(true)
  })
  it('has the avatar’s version of everything the room heard for a line', () => {
    for (const l of m.lines) if (heardFor(m, l)) expect(scene.signedBack).toHaveProperty([heardFor(m, l)])
  })
})

describe('the clock of a recorded call', () => {
  const line = { id: 'a', start: 4, end: 6, text: 'x' }
  it('moves an item and its line together', () => {
    const by = (t: number) => t + 10
    expect(shift({ t: 7, kind: 'heard', line }, by)).toEqual({ t: 17, kind: 'heard', line: { ...line, start: 14, end: 16 } })
    expect(shift({ t: 3, kind: 'signing', since: 2 }, by)).toEqual({ t: 13, kind: 'signing', since: 12 })
    expect(shift({ t: 3, kind: 'signing', since: null }, by)).toEqual({ t: 13, kind: 'signing', since: null })
    expect(shift({ t: 3, kind: 'hearing', text: 'So' }, by)).toEqual({ t: 13, kind: 'hearing', text: 'So' })
  })
  it('finds the next moment when nobody signs or speaks', () => {
    const items: Item[] = [
      { t: 7, kind: 'signed', line },
      { t: 9, kind: 'heard', line: { ...line, start: 6.8, end: 8 } },
    ]
    expect(quietFrom(items, 1)).toBe(1)
    expect(quietFrom(items, 5)).toBeCloseTo(8.4)
    expect(quietFrom(items, 8.4)).toBe(8.4)
  })
})
