import type { Page } from '@playwright/test'

/**
 * Stands in for the network: the server's answers, and the live call's peer connection. The events it plays are the ones a real call
 * sent, so the page's own reader, engine and screens do all the work.
 */
export async function openCallWith(
  page: Page,
  events: { t: number; type: string }[],
  options: { meaning?: unknown; status?: number; picturesPerSecond?: number; heard?: string; seconds?: number; opensAfter?: number } = {},
): Promise<void> {
  await page.route('**/api/session', (r) =>
    options.status
      ? r.fulfill({
          status: options.status,
          json: { error: { code: 'day', message: "Today's live minutes are used up. They start again at midnight UTC." } },
        })
      : r.fulfill({ json: { secret: 's', iceServers: [], seconds: options.seconds ?? 60, ticket: 't' } }),
  )
  await page.route('**/api/session/end', (r) => r.fulfill({ json: { ok: true } }))
  await page.route('**/api/meaning', (r) =>
    options.meaning ? r.fulfill({ json: options.meaning }) : r.fulfill({ status: 502, json: { error: { message: 'no' } } }),
  )
  await page.route('**/api/speech', (r) => r.fulfill({ path: 'public/example/again-1.mp3', contentType: 'audio/mpeg' }))
  await page.route('**/api/heard', (r) =>
    options.heard ? r.fulfill({ json: { text: options.heard } }) : r.fulfill({ status: 502, json: { error: { message: 'no' } } }),
  )
  await page.route('**/api/signed', (r) => r.fulfill({ json: { src: '/example/signed-heard-1.mp4' } }))
  await page.route('https://api.sign-speak.com/**', (r) =>
    r.request().method() === 'POST'
      ? r.fulfill({
          status: 201,
          headers: {
            Location: '/v1/realtime/calls/call_1',
            'Access-Control-Expose-Headers': 'Location',
            'Access-Control-Allow-Origin': '*',
          },
          body: 'v=0\r\n',
        })
      : r.fulfill({
          status: 204,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*' },
        }),
  )
  await page.addInitScript(
    ({ script, pictures, opensAfter }) => {
      // Every camera and microphone the page opens, to see that they are switched off again.
      const opened: MediaStreamTrack[] = []
      const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (c) => {
        const stream = await ask(c)
        opened.push(...stream.getTracks())
        return stream
      }
      class Channel extends EventTarget {
        readyState = 'open'
        onmessage: ((e: { data: string }) => void) | null = null
        send(data: string) {
          const { type } = JSON.parse(data) as { type: string }
          ;(window as unknown as { sent: string[] }).sent.push(type)
          const from = script.filter((e) => (type === 'slr.stop' ? e.t >= 1000 : e.t < 1000))
          for (const e of from) setTimeout(() => this.emit(e), (e.t % 1000) * 1000)
        }
        emit(e: object) {
          this.onmessage?.({ data: JSON.stringify(e) })
        }
      }
      class Peer extends EventTarget {
        iceGatheringState = 'complete'
        connectionState = 'connected'
        localDescription = { sdp: 'v=0\r\n' }
        ontrack = null
        onconnectionstatechange = null
        channel = new Channel()
        createDataChannel = () => this.channel
        addTrack = (track: MediaStreamTrack) => void (window as unknown as { tracks: MediaStreamTrack[] }).tracks.push(track)
        addTransceiver = () => undefined
        createOffer = async () => ({ type: 'offer', sdp: '' })
        setLocalDescription = async () => undefined
        setRemoteDescription = async () => {
          setTimeout(() => this.channel.emit({ type: 'session.admitted' }), opensAfter)
        }
        getStats = async () =>
          new Map([['v', { type: 'outbound-rtp', kind: 'video', framesSent: Math.round((performance.now() / 1000) * pictures) }]])
        close = () => undefined
      }
      Object.assign(window, { RTCPeerConnection: Peer, sent: [], tracks: [], opened })
    },
    { script: events, pictures: options.picturesPerSecond ?? 30, opensAfter: options.opensAfter ?? 50 },
  )
}
