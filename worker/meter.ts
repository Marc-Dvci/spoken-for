import { DurableObject } from 'cloudflare:workers'
import { allow, type Ledger } from './budget.ts'

/** Counts the minutes of live reading handed out today, so an open page can't spend the whole credit. */
export class Meter extends DurableObject {
  async take(visitor: string, minutes: number, perDay: number): Promise<{ ok: boolean; reason?: 'day' | 'visitor' }> {
    const day = new Date().toISOString().slice(0, 10)
    const stored = await this.ctx.storage.get<Ledger>('ledger')
    const { ledger, ...answer } = allow(stored, { day, visitor, minutes, perDay })
    if (answer.ok) await this.ctx.storage.put('ledger', ledger)
    return answer
  }
}
