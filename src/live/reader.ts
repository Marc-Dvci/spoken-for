import type { Signed, Voiced } from '../core/types.ts'
import type { Segment, Stamped } from './events.ts'
import { sentences } from './sentences.ts'

/** Seconds between the end of a spoken line and the moment its final text arrives, measured on live calls. */
export const HEARING_DELAY = 0.75
/** Seconds between the first movement of the hands and the `signing` event, measured on live calls. */
export const NOTICING_DELAY = 1.7
/** Below this length a "line" of signing is a scrap of movement: it holds no sentence, whatever comes back for it. */
export const SHORTEST_LINE = 0.9
/** Seconds to wait for the rest of an unfinished sentence once the hands are down. */
export const PATIENCE = 7

export type Reading = {
  /** Lines IRIS 5 has locked. Earlier drafts are never shown: they can say something else entirely. */
  signed: Signed[]
  heard: Voiced[]
  /** What the room is hearing right now, before the sentence ends. */
  hearing: string
  signing: boolean
  signingSince: number | null
  admitted: boolean
  queue: number | null
  ended: string | null
}

export const nothingYet = (): Reading => ({
  signed: [],
  heard: [],
  hearing: '',
  signing: false,
  signingSince: null,
  admitted: false,
  queue: null,
  ended: null,
})

/**
 * Turns the raw event stream of one live call into signed and heard lines on one clock.
 *
 * The API dates signing from the start of the recognition and speech from the start of the call's sound, so the two are put on the
 * same clock here: the first from the `slr.started` event, the second from how long after a spoken line its text arrives.
 */
export class Reader {
  reading = nothingYet()
  private signZero = 0
  private stretch = 0
  private earlier: Signed[] = []
  private soundLag = Infinity
  private tight = new Map<string, number>()
  private handsUp: number[] = []
  private locked: Segment[] = []
  private complete = false

  take(e: Stamped): Reading {
    const r = this.reading
    switch (e.type) {
      case 'session.waiting':
        return this.set({ queue: e.queue_position })
      case 'session.admitted':
        return this.set({ admitted: true, queue: null })
      case 'session.ended':
        return this.set({ ended: r.ended ?? e.reason })
      case 'error':
        return e.fatal || e.error.fatal ? this.set({ ended: e.error.code }) : r
      case 'slr.started':
        this.signZero = e.t
        this.earlier = r.signed
        this.stretch++
        this.tight.clear()
        this.handsUp = []
        this.locked = []
        this.complete = false
        return r
      case 'slr.stopped':
        return this.set({ signing: false, signingSince: null })
      case 'sign_activity_detection.activity':
        if (e.state === 'signing') this.handsUp.push(e.t - NOTICING_DELAY - this.signZero)
        this.set({ signing: e.state === 'signing', signingSince: e.state === 'signing' ? e.t : null })
        return this.set({ signed: this.lines(e.t) })
      case 'slr.transcript.delta':
      case 'slr.transcript.done': {
        for (const s of e.segments) if (s.status === 'finalizing') this.tight.set(s.end.toFixed(1), s.start)
        this.locked = e.segments.filter(
          (s) => (e.type === 'slr.transcript.done' || s.status === 'final') && s.end - s.start >= SHORTEST_LINE,
        )
        this.complete = e.type === 'slr.transcript.done'
        return this.set({ signed: this.lines(e.t) })
      }
      case 'asr.transcript.delta':
        return this.set({ hearing: e.text })
      case 'asr.transcript.done': {
        if (!e.text.trim()) return this.set({ hearing: '' })
        const first = e.segments[0]
        const last = e.segments.at(-1)
        if (!first || !last) return this.set({ hearing: '' })
        this.soundLag = Math.min(this.soundLag, e.t - last.end)
        const zero = this.soundLag - HEARING_DELAY
        const line = { id: e.item_id, text: e.text.trim(), start: first.start + zero, end: last.end + zero }
        const signed = this.lines(e.t)
        return this.set({
          hearing: '',
          heard: [...r.heard.filter((h) => h.id !== line.id), line],
          ...(signed.length === r.signed.length ? {} : { signed }),
        })
      }
      default:
        return r
    }
  }

  /** Every signed sentence so far, on the clock of the call. */
  private lines(now: number): Signed[] {
    const last = this.locked.at(-1)
    const waited = last !== undefined && !this.reading.signing && now > last.end + this.signZero + PATIENCE
    const segments = this.locked.map((s) => ({ ...s, start: this.raised(s) }))
    return [
      ...this.earlier,
      ...sentences(segments, this.complete || waited).map((s) => ({
        id: `${this.stretch}-${s.segment}-${s.text.length}`,
        start: s.start + this.signZero,
        end: s.end + this.signZero,
        text: s.text,
        segment: s.segment,
      })),
    ]
  }

  /**
   * A locked segment is dated from the end of the one before it, rest included. The draft just before the lock, or the moment the hands
   * came up, tells when the signing really started.
   */
  private raised(s: Segment): number {
    const hands = this.handsUp.find((t) => t > s.start && t < s.end - SHORTEST_LINE)
    return Math.max(s.start, this.tight.get(s.end.toFixed(1)) ?? hands ?? s.start)
  }

  private set(change: Partial<Reading>): Reading {
    this.reading = { ...this.reading, ...change }
    return this.reading
  }
}
