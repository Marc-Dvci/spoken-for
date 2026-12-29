import { useEffect, useRef } from 'react'

/** Shows a live stream, or mirrors the camera. */
export function Live({ stream, label, mirror }: { stream: MediaStream | null; label: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay muted playsInline aria-label={label} style={mirror ? { transform: 'scaleX(-1)' } : undefined} />
}
