import type { Meter } from './meter.ts'
import type { Room } from './room.ts'

export type Env = {
  ASSETS: Fetcher
  ROOM: DurableObjectNamespace<Room>
  METER: DurableObjectNamespace<Meter>
  LIMIT: RateLimit
  /** Secrets, set with `wrangler secret put`. */
  SIGN_SPEAK_API_KEY?: string
  MODEL_API_KEY?: string
  /** When set, the whole site asks for this word first. */
  ACCESS_CODE?: string
  MODEL_URL: string
  MODEL_NAME: string
  MINUTES_PER_DAY: string
}
