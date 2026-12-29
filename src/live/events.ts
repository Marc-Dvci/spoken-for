/** The parts of Sign-Speak's live events this app reads. Unknown events and fields are ignored, as its versioning guide asks. */
export type Segment = { id: string; start: number; end: number; text: string; status?: 'tentative' | 'finalizing' | 'final' }
export type LiveEvent =
  | { type: 'session.waiting'; queue_position: number | null }
  | { type: 'session.admitted' }
  | { type: 'session.ended'; reason: string }
  | { type: 'slr.started' }
  | { type: 'slr.stopped' }
  | { type: 'slr.transcript.delta' | 'slr.transcript.done'; item_id: string; text: string; segments: Segment[]; confidence?: number }
  | { type: 'asr.transcript.delta' | 'asr.transcript.done'; item_id: string; text: string; segments: Segment[] }
  | { type: 'sign_activity_detection.activity'; state: 'signing' | 'idle' }
  | { type: 'usage.update'; usage: { input_seconds: number } }
  | { type: 'error'; error: { code: string; message: string; fatal?: boolean }; fatal?: boolean }

export type Stamped = LiveEvent & { t: number }
