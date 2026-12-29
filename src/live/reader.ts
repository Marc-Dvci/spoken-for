import type { Signed, Voiced } from '../core/types.ts'
import type { Segment, Stamped } from './events.ts'

/** Seconds between the end of a spoken line and the moment its final text arrives, measured on live calls. */
export const HEARING_DELAY = 0.75
/** Seconds between the first movement of the hands and the `signing` event, measured on live calls. */
export const NOTICING_DELAY = 1.7
/** Below this length a "line" of signing is a scrap of movement: IRIS 5 tends to invent a sentence for it. */
export const SHORTEST_LINE = 0.9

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

  take(e: Stamped): Reading {
    const r = this.reading
    switch (e.type) {
      case 'session.waiting':
        return this.set({ queue: e.queue_position })
      case 'session.admitted':
        return this.set({ admitted: true, queue: null })
      case 'session.ended':
        return this.set({ ended: e.reason })
      case 'error':
        return e.fatal || e.error.fatal ? this.set({ ended: e.error.code }) : r
      case 'slr.started':
        this.signZero = e.t
        this.earlier = r.signed
        this.stretch++
        this.tight.clear()
        this.handsUp = []
        return r
      case 'slr.stopped':
        return this.set({ signing: false, signingSince: null })
      case 'sign_activity_detection.activity':
        if (e.state === 'signing') this.handsUp.push(e.t - NOTICING_DELAY - this.signZero)
        return this.set({ signing: e.state === 'signing', signingSince: e.state === 'signing' ? e.t : null })
      case 'slr.transcript.delta':
      case 'slr.transcript.done': {
        for (const s of e.segments) if (s.status === 'finalizing') this.tight.set(s.end.toFixed(1), s.start)
        const locked = e.segments.filter((s) => (e.type === 'slr.transcript.done' || s.status === 'final') && s.text.trim())
        return this.set({ signed: [...this.earlier, ...locked.flatMap((s) => this.signedLine(s))] })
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
        return this.set({ hearing: '', heard: [...r.heard.filter((h) => h.id !== line.id), line] })
      }
      default:
        return r
    }
  }

  private signedLine(s: Segment): Signed[] {
    // A locked line is dated from the end of the one before it, rest included. The draft just before the lock, or the moment the hands
    // came up, tells when the signing really started.
    const raised = this.handsUp.find((t) => t > s.start && t < s.end - SHORTEST_LINE)
    const start = Math.max(s.start, this.tight.get(s.end.toFixed(1)) ?? raised ?? s.start)
    if (s.end - s.start < SHORTEST_LINE) return []
    return [{ id: `${this.stretch}-${s.start.toFixed(1)}`, start: start + this.signZero, end: s.end + this.signZero, text: s.text.trim(), segment: s.id }]
  }

  private set(change: Partial<Reading>): Reading {
    this.reading = { ...this.reading, ...change }
    return this.reading
  }
}
