import { beforeEach, describe, expect, it, vi } from 'vitest'

const tables: Record<string, Array<Record<string, unknown>>> = {}
const listByClinic = vi.fn(async (...args: [table: string, clinicId: string, limit?: number]) => tables[args[0]] ?? [])

vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: (table: string, clinicId: string, limit?: number) => listByClinic(table, clinicId, limit),
  decodeConvexValue: (value: unknown) => value,
  listConvexTable: async (table: string) => tables[table] ?? [],
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))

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
