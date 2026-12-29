/** Under this many pictures a second, small movements of the hands fall between two pictures. IRIS 5 is sent 30. */
export const FEWEST_PICTURES = 15
/** How many checks in a row must agree before the page says anything, or takes it back. */
const IN_A_ROW = 3

export type Counted = { at: number; frames: number }

/**
 * Notices when a computer sends too few pictures for signing to be read well.
 *
 * It is fed the number of pictures sent so far, every second or so. A single slow second changes nothing.
 */
export class PictureRate {
  tooFew = false
  private last: Counted | null = null
  private against = 0

  take(now: Counted): boolean {
    const before = this.last
    this.last = now
    if (!before || now.at <= before.at) return this.tooFew
    const rate = (now.frames - before.frames) / (now.at - before.at)
    this.against = rate < FEWEST_PICTURES !== this.tooFew ? this.against + 1 : 0
    if (this.against >= IN_A_ROW) {
      this.tooFew = !this.tooFew
      this.against = 0
    }
    return this.tooFew
  }
}

/** The pictures the browser has sent on a call, from its own statistics. */
export async function picturesSent(pc: RTCPeerConnection): Promise<number | null> {
  for (const report of (await pc.getStats()).values() as Iterable<{ type: string; kind?: string; framesSent?: number }>)
    if (report.type === 'outbound-rtp' && report.kind === 'video') return report.framesSent ?? null
  return null
}
