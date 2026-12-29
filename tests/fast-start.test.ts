import { expect, it } from 'vitest'
import { fastStart } from '../src/live/fast-start.ts'

const SDP = [
  'v=0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111',
  'a=rtpmap:111 opus/48000/2',
  'a=fmtp:111 minptime=10',
  'm=video 9 UDP/TLS/RTP/SAVPF 96 97 102',
  'a=rtpmap:96 VP8/90000',
  'a=rtpmap:97 rtx/90000',
  'a=fmtp:97 apt=96',
  'a=rtpmap:102 H264/90000',
  'a=fmtp:102 profile-level-id=42e01f',
  '',
].join('\r\n')

it('asks for a sharp picture from the first frame on every video codec, and leaves the rest alone', () => {
  const out = fastStart(SDP).split('\r\n')
  expect(out).toContain('a=fmtp:96 x-google-start-bitrate=2000')
  expect(out).toContain('a=fmtp:102 profile-level-id=42e01f;x-google-start-bitrate=2000')
  expect(out).toContain('a=fmtp:97 apt=96')
  expect(out).toContain('a=fmtp:111 minptime=10')
  expect(out.at(-1)).toBe('')
  expect(out.length).toBe(SDP.split('\r\n').length + 1)
})
