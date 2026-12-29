/** Lowers the first letter unless the sentence starts with "I" or a name of a day. */
export const capitalless = (s: string): string =>
  /^(?:I\b|I'|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
