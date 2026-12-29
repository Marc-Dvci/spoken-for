import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isRoomCode, readMessage, roomCode } from '../src/core/room.ts'

const ask = { type: 'ask', id: 'a', kind: 'number', say: '14 weeks, not 40.', heard: 'We finished in 40 weeks.' }

describe('a room code', () => {
  it('is always one the server accepts', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 6, maxLength: 6 }), (numbers) => isRoomCode(roomCode((n) => numbers.shift()! % n))),
    )
  })
  it.each(['', 'BCDFG', 'BCDFGHJ', 'bcdfgh', 'AEIOU1', 'BCDFG0', '../../'])('refuses %j', (code) => expect(isRoomCode(code)).toBe(false))
})

describe('messages in a room', () => {
  it('lets the signer ask, clear a request and say who they are', () => {
    for (const m of [ask, { type: 'done', id: 'a' }, { type: 'hello', name: 'Dana' }])
      expect(readMessage(JSON.stringify(m), 'signer')).toEqual(m)
  })
  it('lets the interpreter answer', () => {
    for (const m of [
      { type: 'saying', id: 'a' },
      { type: 'later', id: 'a' },
    ])
      expect(readMessage(JSON.stringify(m), 'interpreter')).toEqual(m)
  })
  it('keeps each side to its own messages', () => {
    expect(readMessage(JSON.stringify(ask), 'interpreter')).toBeNull()
    expect(readMessage('{"type":"saying","id":"a"}', 'signer')).toBeNull()
  })
  it('passes on the known fields and nothing else', () => {
    expect(readMessage(JSON.stringify({ ...ask, html: '<script>' }), 'signer')).toEqual(ask)
    expect(readMessage('{"type":"later","id":"a","to":"everyone"}', 'interpreter')).toEqual({ type: 'later', id: 'a' })
  })
  it.each([
    'no json',
    'null',
    '3',
    '{"type":"ask"}',
    '{"type":"done","id":4}',
    JSON.stringify({ ...ask, say: 'x'.repeat(401) }),
    JSON.stringify({ ...ask, kind: 'other' }),
    JSON.stringify({ type: 'hello', name: 'x'.repeat(61) }),
    ' '.repeat(2001),
  ])('drops a message that is malformed or too long (%#)', (data) => expect(readMessage(data, 'signer')).toBeNull())
  it('drops binary data', () => expect(readMessage(new ArrayBuffer(4), 'signer')).toBeNull())
})
