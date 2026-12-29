import { DurableObject } from 'cloudflare:workers'
import { reserve, settle, type Ledger } from './budget.ts'

/** Counts what is handed out today, minutes of live reading or questions to the model, so an open page can't spend it all. */
export class Meter extends DurableObject {
  async take(
    visitor: string,
    minutes: number,
    perDay: number,
    spent = false,
  ): Promise<{ ok: boolean; reason?: 'day' | 'visitor'; ticket: string }> {
    const at = Date.now()
    const ticket = crypto.randomUUID()
    const day = new Date(at).toISOString().slice(0, 10)
    const { ledger, ...answer } = reserve(await this.ctx.storage.get<Ledger>('ledger'), {
      day,
      visitor,
      minutes,
      perDay,
      ticket,
      at,
      spent,
    })
    if (answer.ok) await this.ctx.storage.put('ledger', ledger)
    return { ...answer, ticket }
  }

  async finish(ticket: string): Promise<void> {
    const ledger = settle(await this.ctx.storage.get<Ledger>('ledger'), ticket, Date.now())
    if (ledger) await this.ctx.storage.put('ledger', ledger)
  }
}
