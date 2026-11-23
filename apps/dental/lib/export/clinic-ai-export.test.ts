import { beforeEach, describe, expect, it, vi } from 'vitest'

const tables: Record<string, Array<Record<string, unknown>>> = {}
const read = vi.fn(async (table: string) => tables[table] ?? [])

vi.mock('@/lib/convex/server', () => ({
  decodeConvexValue: (value: unknown) => value,
  listConvexDocumentsByClinic: (table: string) => read(table),
  listConvexDocumentsByWorkspace: (table: string) => read(table),
  listConvexTable: (table: string) => read(table),
  getConvexDocumentByLegacyId: async (table: string, id: string) =>
    (tables[table] ?? []).find((row) => row.id === id) ?? null,
}))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: () => {
      throw new Error('Supabase must not be used')
    },
  },
}))

import { countExportRecords, loadFullClinicData } from './clinic-ai-export'
import { withServiceCostDefaults } from './exporter'

const A = 'clinic-a'
const B = 'clinic-b'

beforeEach(() => {
  read.mockClear()
  Object.keys(tables).forEach((key) => delete tables[key])
  Object.assign(tables, {
    clinics: [{ id: A, name: 'Demo', workspace_id: 'w1' }],
    marketing_campaigns: [{ id: 'c1', clinic_id: A, name: 'Meta' }],
    services: [{ id: 'v1', clinic_id: A, name: 'Resina' }],
    service_supplies: [{ id: 'r1', service_id: 'v1' }, { id: 'r9', service_id: 'v9' }],
    patients: [
      { id: 'p1', clinic_id: A, first_name: 'Ana', campaign_id: 'c1', _id: 'x' },
      { id: 'p9', clinic_id: B, first_name: 'Ajeno' },
    ],
    treatments: [{ id: 't1', clinic_id: A, patient_id: 'p1', service_id: 'v1' }],
    categories: [{ id: 'g1', name: 'Global' }, { id: 'g2', clinic_id: B, name: 'Ajena' }],
    custom_role_templates: [{ id: 'k1', workspace_id: 'w1' }, { id: 'k9', workspace_id: 'w9' }],
    clinic_google_calendar: [{ id: 'gc', clinic_id: A, access_token: 'T0K', refresh_token: 'R3F', calendar_id: 'cal' }],
    invitations: [{ id: 'i1', clinic_id: A, email: 'x@example.com', token: 'INV' }],
    push_subscriptions: [{ id: 'u1', clinic_id: A, endpoint: 'https://push', p256dh: 'PPP', auth: 'AAA' }],
  })
})

describe('full clinic export', () => {
  it('exports the Convex records with their labels', async () => {
    const { data, warnings } = await loadFullClinicData(A)
    expect(countExportRecords(data)).toMatchObject({ clinic: 1, patients: 1, treatments: 1, services: 1, service_supplies: 1 })
    expect((data.patients as unknown[])[0]).toMatchObject({ campaign_name: 'Meta' })
    expect((data.treatments as unknown[])[0]).toMatchObject({ patient_name: 'Ana', service_name: 'Resina' })
    expect(warnings).toEqual([])
  })

  it('contains nothing of another clinic or workspace', async () => {
    const text = JSON.stringify((await loadFullClinicData(A)).data)
    for (const foreign of ['Ajen', B, 'r9', 'k9']) expect(text).not.toContain(foreign)
    expect(text).toContain('Global')
  })

  it('never contains credentials', async () => {
    const text = JSON.stringify((await loadFullClinicData(A)).data)
    for (const secret of ['T0K', 'R3F', 'INV', 'PPP', 'AAA', 'https://push']) expect(text).not.toContain(secret)
    expect(text).toContain('x@example.com')
  })

  it('fails instead of exporting an empty file when the source is down', async () => {
    read.mockRejectedValue(new Error('down'))
    await expect(loadFullClinicData(A)).rejects.toThrow('down')
    read.mockImplementation(async (table: string) => tables[table] ?? [])
    tables.clinics = []
    await expect(loadFullClinicData(A)).rejects.toThrow(/Clinic not found/)
  })
})

describe('service cost defaults', () => {
  it('fills only the missing costs', () => {
    expect(withServiceCostDefaults({ id: 'a' })).toMatchObject({ fixed_cost_per_minute_cents: 0, variable_cost_cents: 0 })
    expect(withServiceCostDefaults({ variable_cost_cents: 150, fixed_cost_per_minute_cents: 20 })).toMatchObject({
      variable_cost_cents: 150,
      fixed_cost_per_minute_cents: 20,
    })
  })
})
