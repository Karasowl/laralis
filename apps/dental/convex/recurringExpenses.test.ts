// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { nextDueDate, processDue } from './recurringExpenses'

type Row = Record<string, any>
let rows: Row[] = []

const ctx = {
  db: {
    query: () => ({ collect: async () => rows.map((row) => ({ ...row })) }),
    insert: async (_table: string, row: Row) => { rows.push({ _id: `c${rows.length}`, ...row }) },
    patch: async (id: string, patch: Row) => { Object.assign(rows.find((row) => row._id === id)!, patch) },
  },
}

const run = (today: string, clinicId: string | null = null) =>
  (processDue as any)._handler(ctx, { secret: 'test', clinicId, today }) as Promise<{ generated_count: number }>

/** Runs the daily job until there is nothing left to create */
async function catchUp(today: string) {
  for (let i = 0; i < 40; i += 1) if ((await run(today)).generated_count === 0) return
}

const template = (over: Row = {}): Row => ({
  _id: 't', id: 't1', clinic_id: 'a', expense_date: '2026-01-31', category: 'Servicios', amount_cents: 50000,
  is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 31, next_recurrence_date: '2026-02-28', ...over,
})
const created = () => rows.filter((row) => row.parent_expense_id).map((row) => row.expense_date)

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = 'test'
  rows = [template()]
})

describe('nextDueDate', () => {
  it('uses the last day of a short month and goes back to the chosen day', () => {
    expect(nextDueDate('2026-01-31', 'monthly', 31, '2026-01-31')).toBe('2026-02-28')
    expect(nextDueDate('2026-02-28', 'monthly', 31, '2026-01-31')).toBe('2026-03-31')
    expect(nextDueDate('2026-03-31', 'monthly', null, '2026-01-31')).toBe('2026-04-30')
    expect(nextDueDate('2027-12-30', 'monthly', 30, '2026-01-30')).toBe('2028-01-30')
    expect(nextDueDate('2028-01-30', 'monthly', 30, '2026-01-30')).toBe('2028-02-29')
  })

  it('uses the chosen day even when it is not the day of the expense', () => {
    expect(nextDueDate('2026-03-15', 'monthly', 5, '2026-03-15')).toBe('2026-04-05')
    expect(nextDueDate('2026-03-05', 'monthly', 20, '2026-03-05')).toBe('2026-04-20')
  })

  it('keeps February 29 for the next leap year', () => {
    expect(nextDueDate('2024-02-29', 'yearly', 29, '2024-02-29')).toBe('2025-02-28')
    expect(nextDueDate('2027-02-28', 'yearly', 29, '2024-02-29')).toBe('2028-02-29')
  })

  it('adds seven days to a weekly expense', () => {
    expect(nextDueDate('2026-12-28', 'weekly', 1, '2026-12-28')).toBe('2027-01-04')
  })
})

describe('processDue', () => {
  it('creates day 31 in every long month and the last day in the short ones', async () => {
    await catchUp('2026-06-30')
    expect(created()).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31', '2026-06-30'])
  })

  it('leaves the number of the invoice empty, because each month has its own', async () => {
    rows = [template({ invoice_number: 'F-1001', vendor: 'Telmex' })]
    await run('2026-02-28')
    expect(rows[1]).toMatchObject({ invoice_number: null, vendor: 'Telmex' })
  })

  it('copies the notes of the person as they are, and leaves them empty without them', async () => {
    rows = [template({ notes: 'Contrato 2026' }), template({ _id: 'u', id: 'u1' })]
    await run('2026-02-28')
    expect(rows.filter((row) => row.parent_expense_id).map((row) => row.notes)).toEqual(['Contrato 2026', null])
  })

  it('does nothing for a cancelled expense, a generated one or a future date', async () => {
    rows = [
      template({ is_recurring: false }),
      template({ _id: 'u', id: 'u1', is_recurring: false, next_recurrence_date: null }),
      template({ _id: 'v', id: 'v1', parent_expense_id: 't1' }),
      template({ _id: 'w', id: 'w1', next_recurrence_date: '2026-07-01' }),
    ]
    expect((await run('2026-06-30')).generated_count).toBe(0)
  })

  it('keeps in each month the fixed cost, the campaign and the supply that the person linked', async () => {
    const links = { related_fixed_cost_id: 'f1', campaign_id: 'm1', related_supply_id: 's1', quantity: 2 }
    rows = [template(links)]
    await run('2026-03-01')
    expect(rows.find((row) => row.parent_expense_id)).toMatchObject(links)
  })

  it('shares each month among the same campaigns, with the same parts', async () => {
    const campaign_shares = [{ campaign_id: 'm1', amount_cents: 30000 }, { campaign_id: 'm2', amount_cents: 15000 }]
    rows = [template({ campaign_id: null, campaign_shares })]
    await run('2026-03-01')
    expect(rows.find((row) => row.parent_expense_id)).toMatchObject({ amount_cents: 50000, campaign_id: null, campaign_shares })
  })

  it('leaves a repeated purchase waiting for somebody to say that it arrived', async () => {
    rows = [
      template({ related_supply_id: 's1', quantity: 2, auto_processed: true }),
      template({ _id: 'u', id: 'u1', related_supply_id: null, quantity: null }),
    ]
    await run('2026-02-28')
    const copies = rows.filter((row) => row.parent_expense_id)
    expect(copies.map((row) => [row.auto_processed, row.arrival_pending])).toEqual([[false, true], [false, false]])
  })

  it('only touches the clinic that asked', async () => {
    rows = [template(), template({ _id: 'u', id: 'u1', clinic_id: 'b' })]
    await run('2026-03-01', 'b')
    expect(rows.filter((row) => row.parent_expense_id).map((row) => row.clinic_id)).toEqual(['b'])
  })
})
