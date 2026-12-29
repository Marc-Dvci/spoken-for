const NAMED =
  /^(?:I\b|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|(?:January|February|March|April|May(?! I\b| we\b)|June|July|August|September|October|November|December)\b)/
/** Lowers the first letter unless the sentence starts with "I", a day or a month. */
export const capitalless = (s: string): string => (NAMED.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
