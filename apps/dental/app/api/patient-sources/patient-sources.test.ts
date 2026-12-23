// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>

let sources: Row[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async () => sources,
  upsertConvexDocumentByLegacyId: async (_table: string, _id: string, row: Row) => {
    sources.push({ ...row, _id: 'internal', _creationTime: 1 })
  },
}))

import { GET, POST } from './route'

const list = async (query = '') =>
  (await (await GET(new NextRequest(`http://localhost/api/patient-sources${query}`))).json()).data as Row[]

beforeEach(() => {
  sources = []
})

describe('patient sources', () => {
  it('offers the one that was just created among the active ones', async () => {
    await POST(new NextRequest('http://localhost/api/patient-sources', {
      method: 'POST',
      body: JSON.stringify({ name: 'Volante' }),
    }))

    const [created] = await list('?active=true')
    expect(created).toMatchObject({ name: 'Volante', is_active: true, clinic_id: 'a' })
    expect(created).not.toHaveProperty('_id')
  })

  it('leaves out only the ones that were turned off', async () => {
    sources = [{ id: '1', name: 'Vieja', is_active: false }, { id: '2', name: 'Importada' }]

    expect((await list('?active=true')).map(({ name }) => name)).toEqual(['Importada'])
    expect(await list()).toHaveLength(2)
  })
})
