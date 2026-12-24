// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, any>

const tables: Record<string, Row[]> = {}

vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async (table: string) => tables[table] ?? [],
  listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
  getConvexDocumentByLegacyId: async (table: string, id: string) =>
    (tables[table] ?? []).find((row) => row.id === id) ?? null,
}))

import { GET as AVAILABILITY } from './availability/route'
import { GET as CLINIC } from './clinic/[slug]/route'

const clinic = (slug: string) => CLINIC(new NextRequest('http://localhost'), { params: { slug } })
const times = () => AVAILABILITY(new NextRequest('http://localhost/api/public/availability?clinic_id=a&date=2027-01-12'))

beforeEach(() => {
  tables.clinics = [{ id: 'a', slug: 'clinica-demo', name: 'Clínica Demo', booking_config: { enabled: true, max_advance_days: 3650 } }]
})

describe('the clinic of a public link', () => {
  it('is found even if the link was typed in capitals', async () => {
    expect((await (await clinic('Clinica-Demo')).json()).data).toMatchObject({ id: 'a' })
  })

  it('does not exist for the public once it was turned off', async () => {
    expect((await times()).status).toBe(200)

    tables.clinics[0].is_active = false

    expect((await clinic('clinica-demo')).status).toBe(404)
    expect((await times()).status).toBe(404)
  })
})
