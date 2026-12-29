import type { LiveEvent, Stamped } from './events.ts'
import { fastStart } from './fast-start.ts'
import { picturesSent, PictureRate } from './picture-rate.ts'

export type Grant = { secret: string; iceServers: RTCIceServer[]; seconds: number; ticket: string }
export type Call = {
  send: (event: { type: string } & Record<string, unknown>) => void
  /** Seconds since the call was admitted. */
  now: () => number
  hangUp: () => void
}

const CALLS = 'https://api.sign-speak.com/v1/realtime/calls'

/**
 * Opens one live Sign-Speak call: the camera's picture goes out, and signing and speech come back as events on a data channel.
 *
 * The browser talks to Sign-Speak directly with a one-use secret. Sound is added before the picture because the API reads the first
 * media section as audio and the second as video.
 */
export async function openCall(
  grant: Grant,
  picture: MediaStreamTrack,
  sound: MediaStreamTrack | null,
  onEvent: (e: Stamped) => void,
  onOver?: () => void,
  onTooFew?: (tooFew: boolean) => void,
): Promise<Call> {
  const pc = new RTCPeerConnection({ iceServers: grant.iceServers })
  const channel = pc.createDataChannel('sign-speak-events')
  if (sound) pc.addTrack(sound, new MediaStream([sound]))
  else pc.addTransceiver('audio')
  picture.contentHint = 'motion'
  pc.addTrack(picture, new MediaStream([picture]))

  let zero = performance.now()
  const now = () => (performance.now() - zero) / 1000
  let over = false

  const admitted = new Promise<void>((resolve, reject) => {
    channel.onmessage = (m: MessageEvent<string>) => {
      const e = JSON.parse(m.data) as LiveEvent
      if (e.type === 'session.admitted') {
        zero = performance.now()
        resolve()
      }
      if (e.type === 'error' && !over) reject(new Error(e.error.code))
      onEvent({ ...e, t: now() } as Stamped)
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed') return
      reject(new Error('connection'))
      if (!over) onEvent({ type: 'session.ended', reason: 'connection', t: now() })
    }
    setTimeout(() => reject(new Error('waiting_timeout')), 90_000)
  })
  admitted.catch(() => undefined)

  await pc.setLocalDescription(await pc.createOffer())
  await gathered(pc)
  const headers = { Authorization: `Bearer ${grant.secret}` }
  let url: URL
  try {
    const answer = await fetch(CALLS, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/sdp' },
      body: pc.localDescription!.sdp,
    }).catch(() => {
      throw new Error('connection')
    })
    if (answer.status !== 201)
      throw new Error(((await answer.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code ?? 'call')
    url = new URL(answer.headers.get('Location')!, CALLS)
    await pc.setRemoteDescription({ type: 'answer', sdp: fastStart(await answer.text()) })
  } catch (error) {
    // The minutes set aside for this call go back, although it never began.
    pc.close()
    onOver?.()
    throw error
  }

  const rate = new PictureRate()
  const watch = setInterval(() => {
    void picturesSent(pc)
      .then((frames) => frames !== null && onTooFew?.(rate.take({ at: now(), frames })))
      .catch(() => undefined)
  }, 1000)
  const hangUp = () => {
    if (over) return
    over = true
    clearInterval(watch)
    onOver?.()
    // Closing the connection first would end the session, and the secret with it.
    void fetch(url, { method: 'DELETE', headers, keepalive: true })
      .catch(() => undefined)
      .finally(() => pc.close())
  }
  try {
    await admitted
  } catch (error) {
    hangUp()
    throw error
  }
  const limit = setTimeout(() => {
    onEvent({ type: 'session.ended', reason: 'time', t: now() })
    hangUp()
  }, grant.seconds * 1000)
  return {
    now,
    send: (event) => {
      if (channel.readyState === 'open') channel.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }))
    },
    hangUp: () => {
      clearTimeout(limit)
      hangUp()
    },
  }
}

/** Waits until the browser knows its own addresses, or two seconds: the first ones are enough on most networks. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve()
    const timer = setTimeout(resolve, 2000)
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return
      clearTimeout(timer)
      resolve()
    })
  })
}
