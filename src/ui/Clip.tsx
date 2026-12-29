import { useEffect, useRef } from 'react'

export type ClipOf = { title: string; caption: string; src: string; from?: number; to?: number }

/** A short signed clip in a dialog, played in a loop with its words underneath. */
export function Clip({ clip, onClose }: { clip: ClipOf; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const { from = 0, to } = clip
  return (
    <dialog
      ref={dialog}
      className="clip"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-label={clip.title}
    >
      <h2>{clip.title}</h2>
      <video
        ref={video}
        src={clip.src}
        autoPlay
        muted
        playsInline
        loop={to === undefined}
        onLoadedMetadata={(e) => (e.currentTarget.currentTime = from)}
        onTimeUpdate={(e) => {
          if (to !== undefined && e.currentTarget.currentTime >= to) e.currentTarget.currentTime = from
        }}
      />
      <p>{clip.caption}</p>
      <button autoFocus onClick={() => dialog.current?.close()}>
        Close
      </button>
    </dialog>
  )
}
