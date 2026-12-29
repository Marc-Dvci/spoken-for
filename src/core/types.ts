/** A line IRIS 5 has locked: what the hands said, with times in seconds from the start of the session. */
export type Signed = {
  id: string
  start: number
  end: number
  text: string
  /** Sign-Speak's id for the segment, so a misreading can be reported. */
  segment?: string
}

/** A line of speech heard in the room. */
export type Voiced = { id: string; start: number; end: number; text: string }

export const KINDS = ['number', 'negation', 'hedge', 'smaller', 'missing'] as const
export type Kind = (typeof KINDS)[number]

/** One difference worth checking between a signed line and what the room heard. */
export type Finding = {
  kind: Kind
  /** The words of the signed line this is about, as they stand in it. */
  signedWords: string
  /** The words of the voiced line this is about, as they stand in it. Empty when nothing was voiced. */
  voicedWords: string
}

/** What one signed line became in the room. */
export type Match = {
  signed: Signed
  voiced: Voiced[]
  findings: Finding[]
}
