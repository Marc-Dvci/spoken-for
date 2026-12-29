/** Reads the parts of a sentence that plain code can compare: quantities, days, "not", hedges and who did what. */

export type Span = { text: string; index: number }
/** `value` is the amount in one spelling; `unit` is empty for a bare number. */
export type Quantity = Span & { value: string; unit: string; raw: string; group: 'number' | 'day' | 'month' }

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  dozen: 12,
}
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
}
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000, k: 1000 }
const ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
}
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
/** Units of time are folded into the smaller one, so "two weeks" equals "14 days". */
const TIME: Record<string, [string, number]> = {
  minute: ['min', 1],
  hour: ['min', 60],
  day: ['day', 1],
  week: ['day', 7],
  month: ['month', 1],
  year: ['month', 12],
}

const WORD = /[$€£]?\d[\d,]*(?:\.\d+)?(?::\d\d)?%?|[a-z]+(?:'[a-z]+)?/gi

export const plain = (text: string): string => text.toLowerCase().replace(/[’‘]/g, "'")

export function tokens(text: string): Span[] {
  return [...text.replace(/[’‘]/g, "'").matchAll(WORD)].map((m) => ({ text: m[0].toLowerCase(), index: m.index }))
}

const singular = (word: string): string => word.replace(/s$/, '')

/** Reads one number starting at token `i`. Returns its value and how many tokens it used. */
function numberAt(t: Span[], i: number, afterArticle = false): { value: number; used: number; clock?: string; percent?: boolean } | null {
  const word = t[i]!.text
  if (/\d/.test(word)) {
    const clock = /^(\d{1,2}):(\d\d)$/.exec(word)
    if (clock) return { value: Number(clock[1]), used: 1, clock: `${Number(clock[1])}:${clock[2]}` }
    let value = Number(word.replace(/[$€£,%]/g, ''))
    let used = 1
    const next = t[i + 1]?.text
    const scale = next === undefined ? undefined : SCALES[next]
    if (scale) {
      value *= scale
      used = 2
    }
    return { value, used, percent: word.endsWith('%') }
  }
  let total = 0
  let current = 0
  let used = 0
  while (t[i + used]) {
    for (const part of t[i + used]!.text.split('-')) {
      if (part in UNITS) current += UNITS[part]!
      else if (part in TENS) current += TENS[part]!
      else if (part in SCALES && part !== 'k' && (used > 0 || afterArticle)) {
        if (part === 'hundred') current = Math.max(current, 1) * 100
        else {
          total += Math.max(current, 1) * SCALES[part]!
          current = 0
        }
      } else if (part === 'and' && used > 0 && nextIsNumber(t, i + used + 1) && current >= 100) {
        // "a hundred and twenty"
      } else return used ? { value: total + current, used } : null
    }
    used++
  }
  return used ? { value: total + current, used } : null
}

const andAHalf = (t: Span[], i: number): boolean => t[i]?.text === 'and' && t[i + 1]?.text === 'a' && t[i + 2]?.text === 'half'

const nextIsNumber = (t: Span[], i: number): boolean => {
  const w = t[i]?.text
  return w !== undefined && (w in UNITS || w in TENS)
}

/** Every quantity in a sentence, in one spelling: "forty thousand dollars" and "$40,000" are both `40000`. */
export function quantities(text: string): Quantity[] {
  const t = tokens(text)
  const out: Quantity[] = []
  const slice = (from: number, to: number) => text.slice(t[from]!.index, t[to]!.index + t[to]!.text.length)
  for (let i = 0; i < t.length; i++) {
    const word = t[i]!.text
    const day = DAYS.indexOf(singular(word))
    if (day >= 0) {
      out.push({ text: slice(i, i), index: t[i]!.index, value: DAYS[day]!, unit: '', raw: DAYS[day]!, group: 'day' })
      continue
    }
    // "may" and "march" are months only with a capital letter.
    if (MONTHS.includes(word) && /[A-Z]/.test(text[t[i]!.index]!) && (t[i]!.index > 0 || (word !== 'may' && word !== 'march'))) {
      out.push({ text: slice(i, i), index: t[i]!.index, value: word, unit: '', raw: word, group: 'month' })
      continue
    }
    if (word === 'half' && t[i + 1]?.text !== 'past') {
      out.push({ text: slice(i, i), index: t[i]!.index, value: '50', unit: '%', raw: '50', group: 'number' })
      continue
    }
    if (word in ORDINALS && t[i + 1]?.text !== 'of' && word !== 'second' && word !== 'first') {
      out.push({
        text: slice(i, i),
        index: t[i]!.index,
        value: String(ORDINALS[word]),
        unit: '#',
        raw: String(ORDINALS[word]),
        group: 'number',
      })
      continue
    }
    const article = (word === 'a' || word === 'an') && t[i + 1] !== undefined
    // "a year and a half" is an amount; "a year" on its own is not.
    if (article && singular(t[i + 1]!.text) in TIME && andAHalf(t, i + 2)) {
      const [base, factor] = TIME[singular(t[i + 1]!.text)]!
      out.push({ text: slice(i, i + 4), index: t[i]!.index, value: String(1.5 * factor), unit: base, raw: '1.5', group: 'number' })
      i += 4
      continue
    }
    if (article && !(t[i + 1]!.text in SCALES) && t[i + 1]!.text !== 'dozen') continue
    const read = numberAt(t, article ? i + 1 : i, article)
    if (!read) continue
    if (andAHalf(t, i + read.used)) {
      read.value += 0.5
      read.used += 3
    }
    const last = i + read.used - 1 + (article ? 1 : 0)
    const after = t[last + 1]?.text
    // "the next one" and "one of them" are not quantities; "one week" is.
    if (read.value === 1 && !/\d/.test(word) && !(after && (singular(after) in TIME || after === 'percent' || after === 'person'))) continue
    let end = last
    let value = String(read.value)
    let raw = value
    let unit = ''
    if (read.clock) value = raw = read.clock.replace(/:00$/, '')
    else if (read.percent || after === 'percent') {
      unit = '%'
      if (after === 'percent') end++
    } else if (after && singular(after) in TIME) {
      const [base, factor] = TIME[singular(after)]!
      let amount = read.value
      end++
      if (andAHalf(t, end + 1)) {
        amount += 0.5
        end += 3
      }
      raw = String(amount)
      value = String(amount * factor)
      unit = base
    }
    out.push({ text: slice(i, end), index: t[i]!.index, value, unit, raw, group: 'number' })
    i = end
  }
  return out
}

/** Same amount, whatever the spelling. A bare number is compared by its digits. */
export function sameQuantity(a: Quantity, b: Quantity): boolean {
  if (a.group !== b.group) return false
  return a.unit && b.unit ? a.unit === b.unit && a.value === b.value : a.raw === b.raw
}

const NOT = /\b(?:not|never|no|none|nobody|nothing|nowhere|neither|nor|without|cannot|(?:[a-z]+n't))\b/gi

/** The words that turn a sentence around. */
export function negations(text: string): Span[] {
  const out: Span[] = []
  for (const m of text.replace(/[’‘]/g, "'").matchAll(NOT)) {
    // "No, I finished it" answers a question; the sentence after it is not negated.
    if (/^no$/i.test(m[0]) && /^\s*,/.test(text.slice(m.index + 2))) continue
    // "14 weeks, not 40" corrects a detail; it does not turn the sentence around.
    if (/^not$/i.test(m[0]) && /,\s*$/.test(text.slice(0, m.index)) && /^\s+(?:\S+\s*){1,3}$/.test(text.slice(m.index + 3))) continue
    out.push({ text: m[0], index: m.index })
  }
  return out
}

const HEDGES =
  /\b(?:i guess|i suppose|i think|i believe|i feel like|i'm not sure(?: if| but)?|i would say|i'd say|maybe|perhaps|probably|possibly|hopefully|sort of|kind of|kinda|sorta|somewhat|a (?:little )?bit|more or less|pretty much|if possible|if that's ok(?:ay)?|might|may be able|could maybe|i was wondering|i hope)\b/gi

/** Words that make a statement sound less sure than it was. */
export function hedges(text: string): Span[] {
  const flat = text.replace(/[’‘]/g, "'")
  return [...flat.matchAll(HEDGES)]
    .filter((m) => !(/^i think$/i.test(m[0]) && /^\s+(?:about|of)\b/i.test(flat.slice(m.index + m[0].length))))
    .filter((m) => !(/^(?:a bit|a little bit)$/i.test(m[0]) && /^\s+(?:of|more|later|longer)\b/i.test(flat.slice(m.index + m[0].length))))
    .filter((m) => !(/^kind of$/i.test(m[0]) && /\b(?:this|that|what|the|a|any|one|some|same|new)\s+$/i.test(flat.slice(0, m.index))))
    .map((m) => ({ text: m[0], index: m.index }))
}

const REDUCED =
  /\b(?:help(?:ed|ing|s)?(?: out)?(?: with| on| to)?|assist(?:ed|ing|s)?(?: with| on| in)?|support(?:ed|ing)?|work(?:ed|ing)? on|(?:was |am |were )?(?:a )?part of|took part in|participat(?:ed|ing) in|contribut(?:ed|ing) to|(?:was |am |were )?involved (?:in|with)|sat in on|was there (?:for|when))\b/gi

/** Phrases that turn somebody's own work into a share of it. */
export const reduced = (text: string): Span[] => [...text.matchAll(REDUCED)].map((m) => ({ text: m[0], index: m.index }))

const OWN =
  /\bI(?:'ve|'m| have| am| was| also| already| personally)*\s+(?:the one who\s+)?(led|lead|leading|manag\w+|ran|run|running|head\w*|direct\w*|buil[dt]\w*|made|making|creat\w+|wrote|writ\w+|design\w*|develop\w*|decid\w+|found|fixed|fixing|solv\w+|train\w*|taught|teach\w*|organi[sz]\w+|start\w*|set up|plann?\w*|finish\w*|open\w*|negotiat\w+|hir\w+|chose|choos\w+|in charge|responsible|handl\w+|prepar\w+|repair\w*|install\w*|launch\w*|present\w*|paint\w*|redesign\w*|coordinat\w+|supervis\w+)\b/i

/** The verb a signer uses for something they did themselves, if there is one. */
export function ownWork(text: string): Span | null {
  const m = OWN.exec(text.replace(/[’‘]/g, "'"))
  return m ? { text: m[0], index: m.index } : null
}

/** First person singular, as the subject. */
export const saysI = (text: string): boolean => /\b(?:I|I'm|I've|I'd|I'll|my|me|myself)\b/.test(text.replace(/[’‘]/g, "'"))

const OTHERS =
  /\b(?:we|they|(?:the|our|my) (?:team|group|manager|boss|company|office|department|colleagues?|coworkers?)|somebody|someone|people)\b/i
/** The subject a claim was handed to, when it is no longer "I". */
export function otherSubject(text: string): Span | null {
  const m = OTHERS.exec(text)
  return m ? { text: m[0], index: m.index } : null
}

const STOP = new Set(
  "a an the and or but so to of in on at for with from by as is are was were be been being am i'm i've i'd i'll i me my we our us you your he she they them their it its this that these those there here have has had do does did done will would can could should just also very really then than too all not don't didn't doesn't won't isn't aren't no yes well um uh about if when".split(
    ' ',
  ),
)
const stem = (w: string): string =>
  w
    .replace(/(?:ies)$/, 'y')
    .replace(/(?:ing|ed|es|s|er|ly)$/, '')
    .replace(/(.)\1$/, '$1')

/** The words that carry the content of a sentence, cut to their stems. */
export const content = (text: string): Set<string> =>
  new Set(
    tokens(text)
      .filter((t) => !STOP.has(t.text) && !/\d/.test(t.text))
      .map((t) => stem(t.text)),
  )

/** How much of the shorter sentence's content the other one shares, from 0 to 1. */
export const overlap = (a: string, b: string): number => share(a, b, Math.min)
/** How much of the longer sentence's content the other one shares, from 0 to 1. Half a sentence is not like the whole. */
export const likeness = (a: string, b: string): number => share(a, b, Math.max)

function share(a: string, b: string, size: (x: number, y: number) => number): number {
  const x = content(a)
  const y = content(b)
  if (!x.size || !y.size) return 0
  let shared = 0
  for (const w of x) if (y.has(w)) shared++
  return shared / size(x.size, y.size)
}
