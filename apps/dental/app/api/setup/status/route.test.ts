import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const tables: Record<string, Array<Record<string, unknown>>> = {}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'clinic-1' }) }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string) => tables[table] ?? [],
  listConvexTable: async (table: string) => tables[table] ?? [],
}))

async function readStatus() {
  const response = await GET(new NextRequest('https://clinica.test/api/setup/status'))
  return (await response.json()).data
}

describe('GET /api/setup/status', () => {
  beforeEach(() => {
    for (const name of Object.keys(tables)) delete tables[name]
  })

  it('counts what was just saved, which does not say if it is active', async () => {
    tables.assets = [{ id: 'asset-1', name: 'Sillón', purchase_price_cents: 3600000 }]
    tables.fixed_costs = [{ id: 'cost-1', concept: 'Renta', amount_cents: 800000 }]

    expect(await readStatus()).toMatchObject({ hasAssets: true, hasFixedCosts: true })
  })

  it('does not count what was turned off', async () => {
    tables.assets = [{ id: 'asset-1', is_active: false }]
    tables.fixed_costs = [{ id: 'cost-1', is_active: false }]

    expect(await readStatus()).toMatchObject({ hasAssets: false, hasFixedCosts: false })
  })
})
