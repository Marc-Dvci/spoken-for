/** The picture IRIS 5 reads from: small enough to go out whole from the first second. */
export const PICTURE = { width: 640, height: 480, frameRate: 30 } as const
const START_KBPS = 2000

/**
 * Makes the browser send a sharp picture from the first frame.
 *
 * WebRTC starts slowly and sends a blurred picture for the first seconds, which is when a short sentence is signed. IRIS 5 then loses
 * small movements: "I don't want to move" came back as "I really want to move". Telling Chrome to start at 2 Mbit/s avoids it.
 * Browsers that don't know the setting ignore it.
 */
export function fastStart(sdp: string): string {
  const lines = sdp.split('\r\n')
  const out: string[] = []
  let video = false
  for (const line of lines) {
    if (line.startsWith('m=')) video = line.startsWith('m=video')
    const codec = video && /^a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\//.exec(line)
    const format = video && /^a=fmtp:(\d+) (.*)$/.exec(line)
    if (format && isCodec(lines, format[1]!)) out.push(`${line};x-google-start-bitrate=${START_KBPS}`)
    else out.push(line)
    if (codec && !lines.some((l) => l.startsWith(`a=fmtp:${codec[1]} `)))
      out.push(`a=fmtp:${codec[1]} x-google-start-bitrate=${START_KBPS}`)
  }
  return out.join('\r\n')
}

const isCodec = (lines: string[], id: string): boolean => lines.some((l) => new RegExp(`^a=rtpmap:${id} (?:VP8|VP9|H264|AV1)/`).test(l))
