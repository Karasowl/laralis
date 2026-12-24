// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { findRow, resetDatabase, seed } from '../prescriptions/memory-database'
import type { Row } from '../prescriptions/prescription-rules'

let denied: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    denied.includes(permission) ? new Response(null, { status: 403 }) : null,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
}))
vi.mock('@/lib/convex/server', async () => (await import('../prescriptions/memory-database')).convexServer)

import { GET, POST } from './route'

const URL = 'http://localhost/api/medications'
const read = (query: Record<string, string> = {}) => GET(new NextRequest(`${URL}?${new URLSearchParams(query)}`))
const names = async (query?: Record<string, string>) =>
  (await (await read(query)).json()).data.map((row: Row) => row.name)
const create = async (body: unknown) => {
  const response = await POST(new NextRequest(URL, { method: 'POST', body: JSON.stringify(body) }))
  return { status: response.status, ...(await response.json().catch(() => null)) }
}

beforeEach(() => {
  resetDatabase()
  denied = []
  seed('medications',
    { id: 'm1', clinic_id: 'a', name: 'Zinc', is_active: true },
    { id: 'm2', clinic_id: null, name: 'Ácido mefenámico', generic_name: 'Mefenámico', category: 'analgesic', strength: '500 mg', is_active: true },
    { id: 'm3', name: 'Ibuprofeno', brand_name: 'Dolorín', category: 'analgesic', strength: '400 mg', is_active: true },
    { id: 'm4', clinic_id: 'a', name: 'ibuprofeno forte', strength: '600 mg', is_active: true },
    { id: 'm5', clinic_id: 'a', name: 'Retirado', is_active: false },
    { id: 'm6', clinic_id: 'b', name: 'De otra clínica', is_active: true })
})

describe('the list of medications', () => {
  it('has the shared ones and the ones of the clinic, in the order of the alphabet', async () => {
    expect(await names()).toEqual(['Ácido mefenámico', 'Ibuprofeno', 'ibuprofeno forte', 'Zinc'])
    expect(await names({ active: 'false' })).toEqual(['Ácido mefenámico', 'Ibuprofeno', 'ibuprofeno forte', 'Retirado', 'Zinc'])
    expect(await names({ category: 'analgesic' })).toEqual(['Ácido mefenámico', 'Ibuprofeno'])
  })

  it('finds them however the accents and the capitals are written', async () => {
    for (const search of ['acido', 'ÁCIDO', 'mefenamico', ' mefenámico  500 ']) {
      expect(await names({ search }), search).toEqual(['Ácido mefenámico'])
    }
    expect(await names({ search: 'dolorin' })).toEqual(['Ibuprofeno'])
    expect(await names({ search: 'ibuprofeno 600 mg' })).toEqual(['ibuprofeno forte'])
    expect(await names({ search: 'clinica' })).toEqual([])
    expect(await names({ search: ' ' })).toHaveLength(4)
  })

  it('does not let out what Convex adds to the rows', async () => {
    expect(JSON.stringify(await (await read()).json())).not.toMatch(/"_|legacy|convex_/)
  })
})

describe('adding a medication', () => {
  it('saves it for the clinic that writes it', async () => {
    const { status, data } = await create({ name: ' Amoxicilina ', clinic_id: 'b', strength: '500 mg' })
    expect(status).toBe(201)
    expect(data).toMatchObject({ name: 'Amoxicilina', clinic_id: 'a', strength: '500 mg', is_active: true })
    expect(findRow('medications', data.id)).toMatchObject({ name: 'Amoxicilina', clinic_id: 'a' })
  })

  it('says which field is not valid', async () => {
    for (const [body, field] of [
      [{ name: '   ' }, 'name'],
      [{ name: 'x'.repeat(256) }, 'name'],
      [{ name: 'Zinc', strength: 5 }, 'strength'],
    ] as const) {
      expect(await create(body)).toMatchObject({ status: 400, code: 'invalid_data', field })
    }
    expect(await create(null)).toMatchObject({ status: 400 })
  })
})

it('asks for the permission to see or to write', async () => {
  denied = ['prescriptions.view', 'prescriptions.create']
  expect((await read()).status).toBe(403)
  expect((await create({ name: '' })).status).toBe(403)
})
