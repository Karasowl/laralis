// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, denied: new Set<string>() }))
const table = (name: string) => (db.tables[name] ??= [])

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/permissions', () => ({ userHasPermission: async (_user: string, _clinic: string, name: string) => !db.denied.has(name) }))
vi.mock('@/lib/middleware/with-permission', () => ({
  withPermission: (_permission: string, handler: any) => (request: NextRequest) =>
    handler(request, { clinicId: 'a', userId: 'u', workspaceId: 'w' }),
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  getConvexDocumentByLegacyId: async (name: string, id: string) => table(name).find((row) => row.id === id) ?? null,
  listConvexDocumentsByClinic: async (name: string, clinicId: string) => table(name).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (name: string) => table(name),
  upsertConvexDocumentByLegacyId: async (name: string, id: string, row: Row) => {
    const found = table(name).find((item) => item.id === id)
    if (found) Object.assign(found, row)
    else table(name).push({ ...row, id })
  },
}))

import { GET, POST } from './route'

const url = 'http://localhost/api/expenses/outside-work'
const read = async (query = '') => (await (await GET(new NextRequest(url + query))).json()).data
const save = async (items: unknown, query = '') => {
  const response = await POST(new NextRequest(url + query, { method: 'POST', body: JSON.stringify({ items }) }))
  const { data, error } = await response.json()
  return { status: response.status, data, error }
}
const pay = (treatment: string, cents: unknown, supply = 'endo') => ({ treatment_id: treatment, supply_id: supply, amount_cents: cents })
const treatment = (id: string, date: string, changes: Row = {}) => ({
  id, clinic_id: 'a', service_id: 'root', patient_id: 'ana', status: 'completed', treatment_date: date,
  price_cents: 500_000, amount_paid_cents: 500_000, variable_cost_cents: 200_000, ...changes,
})

beforeEach(() => {
  db.denied.clear()
  db.tables = {
    treatments: [
      treatment('sep', '2026-09-10'),
      treatment('oct', '2026-10-05'),
      treatment('free', '2026-10-06', { amount_paid_cents: 0 }),
      treatment('open', '2026-10-07', { status: 'scheduled' }),
      treatment('theirs', '2026-10-05', { clinic_id: 'b' }),
    ],
    services: [{ id: 'root', clinic_id: 'a', name: 'Tratamiento de conducto' }],
    patients: [{ id: 'ana', clinic_id: 'a', first_name: 'Ana', last_name: 'Prueba' }],
    supplies: [{ id: 'endo', clinic_id: 'a', name: 'Endodoncia', portions: 1, price_cents: 200_000 }],
    service_supplies: [{ service_id: 'root', supply_id: 'endo', qty: 1 }],
    categories: [{ id: 'others', entity_type: 'expense', name: 'otros', display_name: 'Otros', is_system: true, is_active: true }],
    expenses: [],
  }
})

describe('what is not written down', () => {
  it('lists the charged ones of the clinic, the last one first', async () => {
    const { items, total_cents } = await read()
    expect(items.map((item: Row) => item.treatment_id)).toEqual(['oct', 'sep'])
    expect(items[0]).toMatchObject({
      name: 'Endodoncia', service_name: 'Tratamiento de conducto', patient_name: 'Ana Prueba', missing_cents: 200_000,
    })
    expect(total_cents).toBe(400_000)
  })

  it('keeps to the dates, and to the treatments that it is asked for, charged or not', async () => {
    expect((await read('?from=2026-10-01&to=2026-10-31')).items.map((item: Row) => item.treatment_id)).toEqual(['oct'])
    expect((await read('?treatment_id=free')).items.map((item: Row) => item.treatment_id)).toEqual(['free'])
    expect((await read('?treatment_id=open&treatment_id=theirs')).items).toEqual([])
  })

  it('does not give the name of the patient to who can not see patients', async () => {
    db.denied.add('patients.view')
    expect((await read()).items[0].patient_name).toBeNull()
  })
})

describe('writing it down', () => {
  it('makes an expense with the date of the treatment and what was really paid', async () => {
    expect(await save([pay('oct', 180_050)])).toEqual({ status: 201, data: { created: 1, already: 0, gone: 0, total_cents: 180_050 }, error: undefined })

    expect(table('expenses')).toHaveLength(1)
    expect(table('expenses')[0]).toMatchObject({
      clinic_id: 'a', expense_date: '2026-10-05', amount_cents: 180_050, category: 'Otros', category_id: 'others', description: 'Endodoncia',
      related_treatment_id: 'oct', outside_supply_id: 'endo', is_variable: true, is_recurring: false,
    })
    // It would move the stock, and the name of the patient does not go in the expenses
    expect(table('expenses')[0]).not.toHaveProperty('related_supply_id')
    expect(JSON.stringify(table('expenses')[0])).not.toContain('Ana')
    expect((await read()).items.map((item: Row) => item.treatment_id)).toEqual(['sep'])
  })

  it('does not write twice what is sent twice, not even at the same time', async () => {
    await Promise.all([save([pay('oct', 200_000)]), save([pay('oct', 200_000)])])
    expect((await save([pay('oct', 150_000)])).data).toEqual({ created: 0, already: 1, gone: 0, total_cents: 0 })
    expect(table('expenses')).toHaveLength(1)
    expect(table('expenses')[0].amount_cents).toBe(200_000)
  })

  it('comes back to the list when the expense is deleted', async () => {
    await save([pay('oct', 200_000)])
    db.tables.expenses = []
    expect((await read()).items).toHaveLength(2)
  })

  it('takes zero as an answer', async () => {
    expect((await save([pay('oct', 0)])).status).toBe(201)
    expect((await read()).items.map((item: Row) => item.treatment_id)).toEqual(['sep'])
  })

  it('keeps the place of what had been paid before', async () => {
    table('expenses').push({ id: 'old', clinic_id: 'a', expense_date: '2026-10-05', amount_cents: 50_000, description: 'Endodoncia', category: 'Especialistas', category_id: 'own', subcategory: 'Dentistas' })
    expect((await read()).items.find((item: Row) => item.treatment_id === 'oct').missing_cents).toBe(150_000)

    await save([pay('oct', 150_000)])
    // With the rest of them, in the category that the clinic already uses
    expect(table('expenses')[1]).toMatchObject({ outside_before_cents: 50_000, category: 'Especialistas', category_id: 'own', subcategory: 'Dentistas' })
    expect((await read()).items.map((item: Row) => [item.treatment_id, item.missing_cents])).toEqual([['sep', 200_000]])
  })

  it('writes nothing for another clinic, for what is not done or for what is not in the recipe', async () => {
    expect((await save([pay('theirs', 200_000), pay('open', 200_000), pay('oct', 200_000, 'gloves')])).data)
      .toEqual({ created: 0, already: 0, gone: 3, total_cents: 0 })
    expect((await save([pay('oct', 200_000)], '?clinicId=b')).status).toBe(403)
    expect(table('expenses')).toHaveLength(0)
  })

  it.each([[[]], [[pay('oct', -1)]], [[pay('oct', 10.5)]], [[pay('oct', '200')]], ['nothing']])('refuses %j', async (items) => {
    expect(await save(items)).toMatchObject({ status: 400, error: 'expenses.validation.invalidData' })
    expect(table('expenses')).toHaveLength(0)
  })
})
