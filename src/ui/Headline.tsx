import { Fragment } from 'react'
import { headline } from '../core/ask.ts'
import type { Finding } from '../core/types.ts'

/** What to check in a line. When it doesn't fit, it breaks between its sentences. */
export function Headline({ findings }: { findings: Finding[] }) {
  return (
    <strong>
      {headline(findings)
        .split(/(?<=\.) /)
        .map((sentence, i) => (
          <Fragment key={sentence}>
            {i > 0 && ' '}
            <span className="sentence">{sentence}</span>
          </Fragment>
        ))}
    </strong>
  )
}
