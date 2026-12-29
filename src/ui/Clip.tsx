import { useEffect, useRef } from 'react'
import type { Finding } from '../core/types.ts'
import { Marked } from './Marked.tsx'

/** `src` is null while the clip is being made. */
export type ClipOf = {
  title: string
  signed?: string
  heard?: string
  /** What to mark in the two lines. */
  findings?: Finding[]
  caption?: string
  src: string | null
  from?: number
  to?: number
  problem?: string
}

/** A short signed clip in a dialog, played in a loop with what was signed and what was heard underneath. */
export function Clip({ clip, onClose }: { clip: ClipOf; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const { from = 0, to, findings = [] } = clip
  return (
    <dialog
      ref={dialog}
      className="clip"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-label={clip.title}
    >
      <h2>{clip.title}</h2>
      {clip.src === null ? (
        <div className="making" role="status">
          {clip.problem ?? 'The avatar is getting ready. It takes about five seconds.'}
        </div>
      ) : (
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
      )}
      <dl>
        {clip.signed && (
          <div>
            <dt>Signed</dt>
            <dd className="hand">
              <Marked text={clip.signed} findings={findings} side="signedWords" />
            </dd>
          </div>
        )}
        {clip.heard && (
          <div>
            <dt>Heard</dt>
            <dd>
              <Marked text={clip.heard} findings={findings} side="voicedWords" />
            </dd>
          </div>
        )}
      </dl>
      {clip.caption && <p>{clip.caption}</p>}
      <button autoFocus onClick={() => dialog.current?.close()}>
        Close
      </button>
    </dialog>
  )
}
