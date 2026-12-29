/** The camera at a size IRIS 5 reads well and quickly. */
export const openCamera = (): Promise<MediaStream> =>
  navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' }, audio: false })

export const openMicrophone = async (): Promise<MediaStreamTrack> =>
  // Echo and noise filters are tuned for one voice close by; a meeting has voices across the table.
  (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]!

/** The sound of a call that runs in another tab. */
export async function openTabSound(): Promise<MediaStreamTrack> {
  const shared = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
  shared.getVideoTracks().forEach((t) => t.stop())
  const sound = shared.getAudioTracks()[0]
  if (!sound) throw new Error('That tab was shared without its sound. Choose the tab again and turn on “Also share tab audio”.')
  return sound
}

/** A video file as a live camera track: every frame is drawn as it plays. */
export function filmTrack(video: HTMLVideoElement): { track: MediaStreamTrack; stop: () => void } {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 720
  const pen = canvas.getContext('2d')!
  const timer = setInterval(() => pen.drawImage(video, 0, 0, 960, 720), 1000 / 30)
  const track = canvas.captureStream(30).getVideoTracks()[0]!
  return {
    track,
    stop: () => {
      clearInterval(timer)
      track.stop()
    },
  }
}
