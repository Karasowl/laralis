import { beforeEach, describe, expect, it, vi } from 'vitest'

const tables: Record<string, Array<Record<string, unknown>>> = {}
const listByClinic = vi.fn(async (...args: [table: string, clinicId: string, limit?: number]) => tables[args[0]] ?? [])

vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: (table: string, clinicId: string, limit?: number) => listByClinic(table, clinicId, limit),
  decodeConvexValue: (value: unknown) => value,
  listConvexTable: async (table: string) => tables[table] ?? [],
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))

import { supplyRow } from '@/app/supplies/components/supply-row'
import type { Supply } from '@/lib/types'
import { ClinicDataLoader, buildDataToolsPrompt, executeDataFunction } from './index'

const A = 'clinic-a'
const B = 'clinic-b'

function loader(denied: string[] = []) {
  return new ClinicDataLoader({ clinicId: A, can: async (permission) => !denied.includes(permission) })
}
async function query(args: Record<string, unknown>, denied: string[] = [], name = 'query_clinic_data') {
  return JSON.parse(await executeDataFunction(name, args, loader(denied)))
}

beforeEach(() => {
  listByClinic.mockClear()
  Object.assign(tables, {
    marketing_campaigns: [
      { id: 'c1', clinic_id: A, name: 'Meta Octubre' },
      { id: 'c2', clinic_id: B, name: 'Ajena' },
    ],
    categories: [
      { id: 'fb', name: 'facebook', display_name: 'Facebook' },
      { id: 'own', clinic_id: A, name: 'Radio local' },
      { id: 'fx', clinic_id: B, name: 'Plataforma Ajena' },
    ],
    patient_sources: [{ id: 's1', clinic_id: A, name: 'Referido' }],
    services: [{ id: 'v1', clinic_id: A, name: 'Resina' }],
    patients: [
      { id: 'p1', clinic_id: A, first_name: 'Ana', last_name: 'Luz', campaign_id: 'c1', created_at: '2026-10-02T18:00:00Z', _id: 'x' },
      { id: 'p2', clinic_id: A, first_name: 'Beto', source_id: 's1', referred_by_patient_id: 'p1', created_at: '2026-10-20T18:00:00Z' },
      { id: 'p3', clinic_id: A, first_name: 'Cruz', campaign_id: 'c2', created_at: '2026-11-02T18:00:00Z' },
      { id: 'p9', clinic_id: B, first_name: 'Secreto', campaign_id: 'c2', created_at: '2026-10-03T18:00:00Z' },
    ],
    treatments: [
      { id: 't1', clinic_id: A, patient_id: 'p1', service_id: 'v1', status: 'completed', price_cents: 60000, treatment_date: '2026-10-05', snapshot_costs: { a: 1 } },
      { id: 't2', clinic_id: A, patient_id: 'p1', service_id: 'v1', status: 'completed', price_cents: 40000, treatment_date: '2026-11-05' },
      { id: 't9', clinic_id: B, patient_id: 'p9', service_id: 'v9', status: 'completed', price_cents: 999900, treatment_date: '2026-10-05' },
    ],
    expenses: [{ id: 'e1', clinic_id: A, amount_cents: 5000 }],
  })
})

describe('clinic isolation', () => {
  it('always asks the backend for the authenticated clinic', async () => {
    await query({ table: 'treatments' })
    expect(listByClinic.mock.calls.length).toBeGreaterThan(0)
    expect(listByClinic.mock.calls.every(([, clinicId]) => clinicId === A)).toBe(true)
  })

  it('drops rows of another clinic even if the backend returns them', async () => {
    const result = JSON.stringify([
      await query({ table: 'patients' }),
      await query({ table: 'treatments' }),
      await query({ table: 'marketing_campaigns' }),
      await query({ table: 'patients' }, [], 'describe_clinic_data'),
    ])
    expect(result).not.toContain('Secreto')
    expect(result).not.toContain('Ajena')
    expect(result).not.toContain('9999')
    expect(result).not.toContain(B)
  })

  it('cannot be redirected to another clinic by the model', async () => {
    expect((await query({ table: 'patients', clinic_id: B })).error).toMatch(/Invalid arguments/)
    expect(
      (await query({ table: 'patients', filters: [{ field: 'clinic_id', op: 'eq', value: B }] })).error
    ).toMatch(/Unknown field/)
    expect((await query({ table: 'workspace_users' })).error).toMatch(/Invalid arguments/)
  })
})

describe('queries over joined data', () => {
  it('counts patients by campaign', async () => {
    const { results } = await query({
      table: 'patients',
      filters: [{ field: 'created_at', op: 'gte', value: '2026-10-01' }],
      group_by: ['campaign_name'],
    })
    expect(results).toEqual([
      { campaign_name: 'Meta Octubre', count: 1 },
      { campaign_name: '(sin dato)', count: 2 },
    ])
  })

  it('counts patients who came and their revenue by campaign', async () => {
    const { results } = await query({
      table: 'treatments',
      filters: [{ field: 'status', op: 'eq', value: 'completed' }],
      group_by: ['patient_campaign_name'],
      metrics: [{ op: 'count_distinct', field: 'patient_id' }, { op: 'sum', field: 'price_cents' }],
    })
    expect(results).toEqual([
      {
        patient_campaign_name: 'Meta Octubre',
        count_distinct_patient_id: 1,
        sum_price_cents: 100000,
        sum_price_pesos: '1000.00',
      },
    ])
  })

  it('measures a campaign like the panel, with the patients who were new in the period', async () => {
    const inPeriod = async (from: string, to: string) => (await query({
      table: 'treatments',
      filters: ['treatment_date', 'patient_first_completed_date'].flatMap((field) => [
        { field, op: 'gte', value: from }, { field, op: 'lte', value: to },
      ]),
      group_by: ['patient_campaign_name'],
      metrics: [{ op: 'count_distinct', field: 'patient_id' }],
    })).results

    expect(await inPeriod('2026-10-01', '2026-10-31')).toEqual([
      { patient_campaign_name: 'Meta Octubre', count_distinct_patient_id: 1 },
    ])
    // The same person came back in November, and that is not a result of the campaign
    expect(await inPeriod('2026-11-01', '2026-11-30')).toEqual([])
    expect(buildDataToolsPrompt('2026-12-24')).toContain('patient_first_completed_date')
  })

  it('gives each campaign only its part of a shared expense, and what is left goes without one', async () => {
    tables.marketing_campaigns.push({ id: 'c3', clinic_id: A, name: 'Volantes' })
    const spent = { clinic_id: A, category: 'Marketing', expense_date: '2026-10-05' }
    tables.expenses = [
      { ...spent, id: 'e1', amount_cents: 60000, campaign_id: 'c1' },
      {
        ...spent, id: 'e2', amount_cents: 140000, campaign_id: null,
        campaign_shares: [{ campaign_id: 'c1', amount_cents: 90000 }, { campaign_id: 'c3', amount_cents: 30000 }],
      },
    ]
    const amount = { op: 'sum', field: 'amount_cents' }
    const { results } = await query({ table: 'expenses', group_by: ['campaign_name'], metrics: [amount] })
    expect(results.map((row: Record<string, unknown>) => [row.campaign_name, row.sum_amount_cents])).toEqual([
      ['Meta Octubre', 150000], ['Volantes', 30000], ['(sin dato)', 20000],
    ])
    const flyers = { table: 'expenses', filters: [{ field: 'campaign_name', op: 'eq', value: 'Volantes' }] }
    expect((await query({ ...flyers, metrics: [amount] })).results[0].sum_amount_cents).toBe(30000)
    // It is still one expense for any other question
    const all = await query({ table: 'expenses', metrics: [{ op: 'count' }, amount] })
    expect(all.results[0]).toMatchObject({ count: 2, sum_amount_cents: 200000 })
    const listed = (denied: string[] = []) => query({ table: 'expenses', filters: [{ field: 'id', op: 'eq', value: 'e2' }] }, denied)
    expect((await listed()).results).toEqual([expect.objectContaining({
      amount_cents: 140000, campaign_shares: [expect.objectContaining({ campaign_name: 'Meta Octubre' }), expect.objectContaining({ campaign_name: 'Volantes' })],
    })])
    expect(JSON.stringify(await listed(['campaigns.view']))).not.toContain('Volantes')
  })

  it('resolves sources and referrals, and hides internal columns', async () => {
    const { results } = await query({ table: 'patients', filters: [{ field: 'id', op: 'eq', value: 'p2' }] })
    expect(results[0]).toMatchObject({ source_name: 'Referido', referred_by_name: 'Ana Luz' })
    const all = JSON.stringify([await query({ table: 'treatments' }), await query({ table: 'patients' })])
    expect(all).not.toContain('snapshot_costs')
    expect(all).not.toContain('"_id"')
  })
})

describe('patient origin', () => {
  const origin = (extra: Record<string, unknown>) => ({ clinic_id: A, first_name: 'X', ...extra })

  it('separates the four origins from records without one', async () => {
    tables.patients = [
      origin({ id: '1', campaign_id: 'c1' }),
      origin({ id: '2', referred_by_patient_id: '1' }),
      origin({ id: '3', platform_id: 'fb' }),
      origin({ id: '4', acquisition_type: 'direct' }),
      origin({ id: '5' }),
    ]
    const { results } = await query({ table: 'patients', group_by: ['acquisition_type'] })
    expect(results.map((row: { acquisition_type: string }) => row.acquisition_type)).toEqual([
      'campaign', 'referral', 'organic', 'direct', '(sin dato)',
    ])
  })

  it('names shared and own platforms, never those of another clinic', async () => {
    tables.patients = [
      origin({ id: '1', platform_id: 'fb' }),
      origin({ id: '2', platform_id: 'own' }),
      origin({ id: '3', platform_id: 'fx' }),
    ]
    const { results } = await query({ table: 'patients', fields: ['id', 'platform_name'], order_by: { field: 'id' } })
    expect(results.map((row: { platform_name: string | null }) => row.platform_name)).toEqual(['Facebook', 'Radio local', null])
  })

  it('gives treatments the origin of their patient', async () => {
    const { results } = await query({ table: 'treatments', group_by: ['patient_acquisition_type'] })
    expect(results).toEqual([{ patient_acquisition_type: 'campaign', count: 2 }])
  })
})

describe('permissions', () => {
  it('denies a table the user cannot see without reading it', async () => {
    expect((await query({ table: 'expenses' }, ['expenses.view'])).error).toMatch(/permission/)
    expect(listByClinic).not.toHaveBeenCalled()
  })

  it('removes labels coming from tables the user cannot see', async () => {
    const result = await query({ table: 'treatments', group_by: ['patient_campaign_name'] }, ['campaigns.view'])
    expect(result.error).toMatch(/Unknown field/)
    expect(JSON.stringify(await query({ table: 'patients' }, ['campaigns.view']))).not.toContain('Meta Octubre')
  })
})

describe('numbers the screens calculate', () => {
  const paid = { clinic_id: A, patient_id: 'p1', service_id: 'v1', status: 'completed', price_cents: 60000, amount_paid_cents: 60000, is_paid: true }

  beforeEach(() => {
    tables.treatments = [
      { ...paid, id: 't1', treatment_date: '2026-10-05', fixed_cost_per_minute_cents: 100, minutes: 60, variable_cost_cents: 4000 },
      { ...paid, id: 't2', treatment_date: '2026-10-06', amount_paid_cents: 20000, is_paid: false },
      { ...paid, id: 't3', treatment_date: '2026-10-07', is_refunded: true },
      { ...paid, id: 't4', treatment_date: '2026-10-08', status: 'cancelled' },
      { ...paid, id: 't5', treatment_date: '2026-09-30', patient_id: 'p2', status: 'scheduled', is_paid: false, amount_paid_cents: 0 },
    ]
  })

  it('adds up the income of a period without refunds, cancellations or debts', async () => {
    const { results } = await query({
      table: 'treatments',
      filters: [{ field: 'treatment_date', op: 'gte', value: '2026-10-01' }],
      metrics: [{ op: 'sum', field: 'income_cents' }, { op: 'sum', field: 'pending_balance_cents' }],
    })
    expect(results[0]).toMatchObject({ sum_income_cents: 80000, sum_income_pesos: '800.00', sum_pending_balance_cents: 40000 })
  })

  it('uses the cost saved the day of the treatment', async () => {
    const { results } = await query({ table: 'treatments', filters: [{ field: 'id', op: 'eq', value: 't1' }] })
    expect(results[0]).toMatchObject({ cost_cents: 10000, profit_cents: 50000 })
  })

  it('counts a patient as new on their first completed treatment, not when they were captured or booked', async () => {
    const { results } = await query({ table: 'patients', fields: ['id', 'first_completed_date', 'last_completed_date'], order_by: { field: 'id' } })
    expect(results.slice(0, 2)).toEqual([
      { id: 'p1', first_completed_date: '2026-10-05', last_completed_date: '2026-10-07' },
      { id: 'p2', first_completed_date: null, last_completed_date: null },
    ])
  })

  it('converts a lead when they come, not when someone registers them', async () => {
    const lead = { clinic_id: A, status: 'converted', created_at: '2026-10-01T15:00:00.000Z' }
    tables.leads = [
      { ...lead, id: 'l1', converted_patient_id: 'p1' },
      { ...lead, id: 'l2', converted_patient_id: 'p2' },
    ]
    const asked = { table: 'leads', fields: ['id', 'first_completed_date'], order_by: { field: 'id' } }
    expect((await query(asked)).results).toEqual([
      { id: 'l1', first_completed_date: '2026-10-05' },
      { id: 'l2', first_completed_date: null },
    ])
    // Who may not see the treatments does not learn from the leads who came
    expect(JSON.stringify(await query(asked, ['treatments.view']))).not.toContain('2026-10-05')
  })

  it('adds up the equipment that has its price and its useful life under other names', async () => {
    tables.assets = [
      { id: 'a1', clinic_id: A, name: 'Silla', acquisition_cost_cents: 24_000_000, useful_life_years: 5 },
      { id: 'a2', clinic_id: A, name: 'Lámpara', purchase_price_cents: 1_200_000, depreciation_months: 12 },
    ]
    const sum = (field: string) => ({ op: 'sum', field })
    const { results } = await query({ table: 'assets', metrics: [sum('purchase_price_cents'), sum('monthly_depreciation_cents')] })
    expect(results).toEqual([expect.objectContaining({ sum_purchase_price_cents: 25_200_000, sum_monthly_depreciation_cents: 500_000 })])
  })

  it('says how a supply is with the status of its screen, where a zero may be one that nobody counted', async () => {
    const cotton = { id: 'm4', clinic_id: A, name: 'Algodón', stock_quantity: 0, price_cents: 5000 }
    tables.supplies = [
      { id: 'm1', clinic_id: A, name: 'Guantes', stock_quantity: 0, min_stock_alert: 5, stock_counted: true },
      { id: 'm2', clinic_id: A, name: 'Cemento', stock_quantity: 4, min_stock_alert: 5 },
      { id: 'm3', clinic_id: A, name: 'Sutura', stock_quantity: 500, min_stock_alert: 5 },
      cotton,
    ]
    const { results } = await query({ table: 'supplies', fields: ['name', 'stock_status'] })
    expect(results.map((row: Record<string, unknown>) => row.stock_status)).toEqual([
      'out', 'low', 'ok', supplyRow(cotton as unknown as Supply, '').stock_status,
    ])
  })

  it('finds the prescriptions that expired by their last day, because the saved status stays active', async () => {
    const issued = { clinic_id: A, patient_id: 'p1', status: 'active', prescription_date: '2026-11-01' }
    const expired = {
      table: 'prescriptions',
      filters: [{ field: 'status', op: 'eq', value: 'active' }, { field: 'valid_until', op: 'lt', value: '2026-12-24' }],
      fields: ['id', 'valid_until'],
    }
    // It can be asked for before any prescription has a last day
    tables.prescriptions = [{ ...issued, id: 'r1' }]
    expect((await query(expired)).results).toEqual([])
    tables.prescriptions.push({ ...issued, id: 'r2', valid_until: '2026-12-23' }, { ...issued, id: 'r3', valid_until: '2026-12-24' })
    expect((await query(expired)).results).toEqual([{ id: 'r2', valid_until: '2026-12-23' }])
    expect(buildDataToolsPrompt('2026-12-24')).toMatch(/\*\*prescriptions\*\*.*valid_until before today is Expired/)
  })

  it('does not add up money for who cannot see the financial reports', async () => {
    const denied = ['financial_reports.view']
    expect((await query({ table: 'treatments', metrics: [{ op: 'sum', field: 'price_cents' }] }, denied)).error).toMatch(/permission/)
    expect((await query({ table: 'treatments', fields: ['profit_cents'] }, denied)).error).toMatch(/Unknown field/)
    expect(JSON.stringify(await query({ table: 'treatments' }, denied))).not.toMatch(/income_cents|cost_cents|profit_cents/)
    // They can still see each price and count, as on the Treatments screen
    expect((await query({ table: 'treatments', group_by: ['status'] }, denied)).results).toHaveLength(3)
  })
})

describe('failures', () => {
  it('reports backend errors without leaking details', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listByClinic.mockRejectedValueOnce(new Error('secret-host down'))
    const result = await query({ table: 'patients' })
    expect(result.error).toMatch(/could not be read/)
    expect(JSON.stringify(result)).not.toContain('secret-host')
    spy.mockRestore()
  })

  it('documents every table in the prompt', () => {
    const prompt = buildDataToolsPrompt('2026-11-22')
    expect(prompt).toContain('Today is 2026-11-22')
    expect(prompt).toContain('**prescriptions**')
  })
})
