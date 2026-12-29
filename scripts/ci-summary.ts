/** Writes the test count, the coverage and the evaluation as tables for the run page: node scripts/ci-summary.ts <vitest.json> <coverage.json> */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { score } from '../eval/score.ts'

type Tests = {
  numTotalTests: number
  numPassedTests: number
  numPendingTests: number
  testResults: { name: string; assertionResults: object[] }[]
}
type Row = { lines: { pct: number }; branches: { pct: number } }
const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T
const [tests, coverage] = process.argv.slice(2)
const t = read<Tests>(tests!)
const c = read<Record<string, Row>>(coverage!)
const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')

console.log(`### ${t.numPassedTests} of ${t.numTotalTests} unit and server tests passed, ${t.numPendingTests} skipped\n`)
console.log(table(['File', 'Tests'], t.testResults.map((f) => [basename(f.name), f.assertionResults.length] as [string, number]).sort()))
console.log('\n### Coverage\n')
console.log(
  table(
    ['Module', 'Lines %', 'Branches %'],
    Object.entries(c).map(([file, r]) => [
      file === 'total' ? '**All**' : file.replace(/^.*?((?:src|worker)[\\/])/, '$1'),
      r.lines.pct,
      r.branches.pct,
    ]),
  ),
)
console.log('\n### Held-out sentences\n')
const [rules, both] = [score('held-out', false), score('held-out', true)]
console.log(
  table(
    ['', 'Fixed rules alone', 'Rules and model'],
    [
      ...Object.keys(both.caught).map((k) => [k, rules.caught[k]!.join(' of '), both.caught[k]!.join(' of ')]),
      ['**All changes caught**', rules.all.join(' of '), both.all.join(' of ')],
      ['Faithful versions sent to check', rules.false.join(' of '), both.false.join(' of ')],
    ],
  ),
)
