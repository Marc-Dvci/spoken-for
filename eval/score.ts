/** Scores the recorded readings. No network: `node eval/score.ts [tuning|held-out] [--list]` */
import { KINDS } from '../src/core/types.ts'
import { answers, items, verdict } from './set.ts'

const [which = 'held-out'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const model = answers()
export type Score = { caught: Record<string, [number, number]>; all: [number, number]; false: [number, number] }
export function score(set: string, withModel: boolean): Score {
  const all = items()
    .filter((i) => i.set === set)
    .map((i) => verdict(i, model[i.id] ?? null, withModel))
  const altered = all.filter((v) => v.kind)
  const faithful = all.filter((v) => !v.kind)
  const count = (vs: typeof all): [number, number] => [vs.filter((v) => v.found.length).length, vs.length]
  return {
    caught: Object.fromEntries(KINDS.map((k) => [k, count(altered.filter((v) => v.kind === k))])),
    all: count(altered),
    false: count(faithful),
  }
}
if (process.argv[1]?.endsWith('score.ts')) {
  for (const withModel of [false, true]) {
    const s = score(which, withModel)
    console.log(`\n${which}, ${withModel ? 'rules and model' : 'rules alone'}`)
    for (const [k, [n, of]] of Object.entries(s.caught)) console.log(`  ${k.padEnd(9)} ${n} of ${of} caught`)
    console.log(`  all       ${s.all[0]} of ${s.all[1]} caught\n  faithful  ${s.false[0]} of ${s.false[1]} flagged by mistake`)
  }
  if (process.argv.includes('--list'))
    for (const i of items().filter((i) => i.set === which)) {
      const v = verdict(i, model[i.id] ?? null, true)
      if (Boolean(v.found.length) !== Boolean(v.kind))
        console.log(
          `\n${v.kind ? `MISSED ${v.kind}` : `FALSE ${v.found}`} ${v.id}\n  script ${v.script}\n  read   ${v.signed}\n  heard  ${v.voiced}\n  model  ${JSON.stringify(model[i.id])}`,
        )
    }
}
