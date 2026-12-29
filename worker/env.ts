import type { Meter } from './meter.ts'
import type { Room } from './room.ts'

export type Env = {
  ROOM: DurableObjectNamespace<Room>
  METER: DurableObjectNamespace<Meter>
  LIMIT: RateLimit
  /** Secrets, set with `wrangler secret put`. */
  SIGN_SPEAK_API_KEY?: string
  MODEL_API_KEY?: string
  /** An OpenAI-compatible address that serves MODEL_NAME. */
  MODEL_URL?: string
  MODEL_NAME: string
  MINUTES_PER_DAY: string
  QUESTIONS_PER_DAY: string
}
