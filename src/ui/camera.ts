import { PICTURE } from '../live/fast-start.ts'

/** The camera at the size IRIS 5 reads from. */
export const openCamera = (): Promise<MediaStream> =>
  navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: PICTURE.width },
      height: { ideal: PICTURE.height },
      frameRate: { ideal: PICTURE.frameRate },
      facingMode: 'user',
    },
    audio: false,
  })

export const openMicrophone = async (): Promise<MediaStreamTrack> =>
  // Echo and noise filters are tuned for one voice close by; a meeting has voices across the table.
  (
    await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
  ).getAudioTracks()[0]!

/** The sound of a call that runs in another tab. */
export async function openTabSound(): Promise<MediaStreamTrack> {
  if (!('getDisplayMedia' in navigator.mediaDevices))
    throw new Error('This browser cannot listen to a tab. Open the page in Chrome or Edge on a computer.')
  const shared = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
  shared.getVideoTracks().forEach((t) => t.stop())
  const sound = shared.getAudioTracks()[0]
  if (!sound)
    throw new Error('That tab was shared without its sound. In Chrome or Edge, choose the tab again and turn on “Also share tab audio”.')
  return sound
}

/** A video file as a live camera track: every frame is drawn as it plays. */
export function filmTrack(video: HTMLVideoElement): { track: MediaStreamTrack; stop: () => void } {
  const canvas = document.createElement('canvas')
  canvas.width = PICTURE.width
  canvas.height = PICTURE.height
  const pen = canvas.getContext('2d')!
  const timer = setInterval(() => pen.drawImage(video, 0, 0, canvas.width, canvas.height), 1000 / PICTURE.frameRate)
  const track = canvas.captureStream(PICTURE.frameRate).getVideoTracks()[0]!
  return {
    track,
    stop: () => {
      clearInterval(timer)
      track.stop()
    },
  }
}
