import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const failing = new Set<string>()
/** These are saved, and the answer gets lost on the way back */
const losing = new Set<string>()
/** From this write on, Convex does not answer anything */
const dropping = new Set<string>()
let down = false

const find = (table: string, id: string) => (tables[table] ??= []).find((row) => row.id === id)
const upsert = vi.fn(async (table: string, id: string, row: Row) => {
  const known = find(table, id)
  if (known) Object.assign(known, row)
  else tables[table].push({ ...row })
  if (losing.delete(table)) throw new Error('the answer was lost')
})
const patch = vi.fn(async (table: string, id: string, values: Row) => {
  if (dropping.delete(id)) down = true
  if (down || failing.delete(id)) throw new Error('the connection dropped')
  Object.assign(find(table, id)!, values)
  if (losing.delete(id)) throw new Error('the answer was lost')
})
const remove = vi.fn(async (table: string, id: string) => {
  if (down) throw new Error('the connection dropped')
  tables[table] = tables[table].filter((row) => row.id !== id)
})

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/convex/supabase-runtime-mirror', () => ({ createMirroredSupabaseClient: () => ({}) }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true }))
vi.mock('@/lib/convex/server', () => ({
  decodeConvexValue: (value: unknown) => value,
  getConvexDocumentByLegacyId: async (table: string, id: string) => {
    if (down) throw new Error('the connection dropped')
    return find(table, id) ?? null
  },
  listConvexTable: async (table: string) => tables[table] ?? [],
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  upsertConvexDocumentByLegacyId: (table: string, id: string, row: Row) => upsert(table, id, row),
  patchConvexDocumentByLegacyId: (table: string, id: string, values: Row) => patch(table, id, values),
  deleteConvexDocumentByLegacyId: (table: string, id: string) => remove(table, id),
}))

import { ClinicDataLoader } from '../data-tools'
import { prepareAction, runAction, type ActionContext } from './run'

const A = 'aaaaaaaa-0000-4000-8000-000000000001'
const LIMPIEZA = 'aaaaaaaa-0000-4000-8000-000000000011'
const CORONA = 'aaaaaaaa-0000-4000-8000-000000000012'
const LUZ = 'aaaaaaaa-0000-4000-8000-000000000021'
const CARD = 'aaaaaaaa-0000-4000-8000-000000000099'

const context = (): ActionContext => ({
  clinicId: A,
  userId: 'ana',
  loader: new ClinicDataLoader({ clinicId: A, can: async () => true }),
  today: '2026-12-23',
  text: { t: (key) => key, money: (cents) => `$${cents / 100}`, locale: 'es-MX' },
})
const service = (id: string) => find('services', id)!

beforeEach(() => {
  upsert.mockClear()
  patch.mockClear()
  failing.clear()
  losing.clear()
  dropping.clear()
  down = false
  Object.assign(tables, {
    services: [
      { id: LIMPIEZA, clinic_id: A, name: 'Limpieza', price_cents: 100_000, original_price_cents: 100_000, est_minutes: 0 },
      {
        id: CORONA, clinic_id: A, name: 'Corona', price_cents: 270_000, original_price_cents: 300_000, est_minutes: 0,
        discount_type: 'percentage', discount_value: 10,
      },
    ],
    categories: [{ id: LUZ, name: 'servicios', display_name: 'Servicios', entity_type: 'expense' }],
    expenses: [],
    action_logs: [],
    settings_time: [],
    fixed_costs: [],
    assets: [],
    supplies: [],
    service_supplies: [],
  })
})

describe('confirming a card', () => {
  const change = { service_id: CORONA, new_price_cents: 280_000 }

  it('saves exactly what the card showed, and nothing before that', async () => {
    const { params, preview } = await prepareAction('update_service_price', change, context())
    expect(patch).not.toHaveBeenCalled()

    await runAction('update_service_price', params, context(), { suggestionId: CARD, shown: preview.changes })
    expect(preview.changes).toEqual([
      { field: 'price', before: { kind: 'money', cents: 270_000 }, after: { kind: 'money', cents: 280_000 } },
      {
        field: 'discount',
        before: { kind: 'discount', type: 'percentage', value: 10 },
        after: { kind: 'discount', type: 'none', value: 0 },
      },
    ])
    expect(service(CORONA)).toMatchObject({ price_cents: 280_000, original_price_cents: 280_000, discount_type: 'none', discount_value: 0 })
  })

  it('does nothing the second time, even if the price changed in between', async () => {
    const first = await runAction('update_service_price', change, context(), { suggestionId: CARD })
    service(CORONA).price_cents = 500_000
    const second = await runAction('update_service_price', change, context(), { suggestionId: CARD })
    expect(second.result.message).toBe(first.result.message)
    expect(service(CORONA).price_cents).toBe(500_000)
    expect(tables.action_logs).toHaveLength(1)
  })

  it('records one expense when the same card arrives twice at once', async () => {
    const expense = { amount_cents: 50_000, category_id: LUZ, description: 'recibo de luz', expense_date: '2026-12-22' }
    await Promise.all([1, 2].map(() => runAction('create_expense', expense, context(), { suggestionId: CARD })))
    expect(tables.expenses).toHaveLength(1)
    expect(tables.expenses[0]).toMatchObject({ clinic_id: A, amount_cents: 50_000, category: 'Servicios', expense_date: '2026-12-22' })
  })

  it('saves nothing when the data is no longer what the person saw', async () => {
    const { preview } = await prepareAction('update_service_price', change, context())
    service(CORONA).price_cents = 290_000
    await expect(
      runAction('update_service_price', change, context(), { suggestionId: CARD, shown: preview.changes })
    ).rejects.toMatchObject({ code: 'DATA_CHANGED' })
    expect(service(CORONA).price_cents).toBe(290_000)
  })

  it('puts every price back when one of them cannot be saved', async () => {
    failing.add(CORONA)
    await expect(
      runAction('bulk_update_prices', { change_type: 'percentage', change_value: 10 }, context(), { suggestionId: CARD })
    ).rejects.toMatchObject({ code: 'SAVE_FAILED' })
    expect(service(LIMPIEZA)).toMatchObject({ price_cents: 100_000, original_price_cents: 100_000 })
    expect(service(CORONA)).toMatchObject({ price_cents: 270_000, discount_value: 10 })
    expect(tables.action_logs).toHaveLength(0)
  })

  it('undoes also what was saved and never answered, so "nothing was saved" is true', async () => {
    losing.add(CORONA)
    const bulk = { change_type: 'percentage', change_value: 10 }
    await expect(runAction('bulk_update_prices', bulk, context(), { suggestionId: CARD })).rejects.toMatchObject({ code: 'SAVE_FAILED' })
    expect([service(LIMPIEZA).price_cents, service(CORONA).price_cents]).toEqual([100_000, 270_000])

    losing.add('expenses')
    const expense = { amount_cents: 50_000, category_id: LUZ, description: 'recibo de luz', expense_date: '2026-12-22' }
    await expect(runAction('create_expense', expense, context(), { suggestionId: CARD })).rejects.toMatchObject({ code: 'SAVE_FAILED' })
    expect(tables.expenses).toHaveLength(0)
  })

  it('never undoes what another try of the same card already saved', async () => {
    const expense = { amount_cents: 50_000, category_id: LUZ, description: 'recibo de luz', expense_date: '2026-12-22' }
    let fail = () => {}
    upsert.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => (fail = () => reject(new Error('the answer was lost')))))
    const first = runAction('create_expense', expense, context(), { suggestionId: CARD })
    await vi.waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    await runAction('create_expense', expense, context(), { suggestionId: CARD })
    fail()
    expect((await first).result.message).toContain('results.done')
    expect(tables.expenses).toHaveLength(1)
  })

  it('leaves alone what someone else saved in the meantime', async () => {
    patch.mockImplementationOnce(async (table, id) => {
      Object.assign(find(table, id)!, { price_cents: 123_400, updated_at: 'later' })
      throw new Error('the connection dropped')
    })
    await expect(runAction('update_service_price', change, context(), { suggestionId: CARD })).rejects.toMatchObject({ code: 'SAVE_FAILED' })
    expect(service(CORONA).price_cents).toBe(123_400)
  })

  it('does not claim that nothing was saved when it could not check it', async () => {
    dropping.add(CORONA)
    await expect(runAction('update_service_price', change, context(), { suggestionId: CARD })).rejects.toMatchObject({ code: 'PARTIALLY_SAVED' })
  })
})

describe('what the card refuses', () => {
  it.each([
    ['a price that is not a number', 'update_service_price', { service_id: LIMPIEZA, new_price_cents: true }, 'INVALID_PARAMETERS'],
    ['a service of another clinic', 'update_service_price', { service_id: A, new_price_cents: 5 }, 'SERVICE_NOT_FOUND'],
    ['a date in words', 'create_expense', { amount_cents: 5, category_id: LUZ, description: 'x', expense_date: 'ayer' }, 'INVALID_DATE'],
    ['a day that does not exist', 'compare_periods', { period1_start: '2026-13-45', period1_end: '2026-13-46', period2_start: '2026-12-01', period2_end: '2026-12-31' }, 'INVALID_PARAMETERS'],
  ] as const)('%s', async (_name, action, params, code) => {
    const run = action === 'compare_periods' ? runAction(action, params, context(), { suggestionId: CARD }) : prepareAction(action, params, context())
    await expect(run).rejects.toMatchObject({ code })
    expect(patch).not.toHaveBeenCalled()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('leaves out the parameters the model sends empty', async () => {
    const { params } = await prepareAction('simulate_price_change', { service_id: null, change_type: 'percentage', change_value: '10' }, context())
    expect(params).toEqual({ change_type: 'percentage', change_value: 10 })
  })
})
