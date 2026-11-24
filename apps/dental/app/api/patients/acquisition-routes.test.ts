// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const upsert = vi.fn((...args: unknown[]) => Promise.resolve(args))
const patch = vi.fn((...args: unknown[]) => Promise.resolve(args))
let stored: Record<string, unknown> = {}

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldCompareConvexData: () => false,
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async () => [],
  listConvexTable: async () => [],
  getConvexDocumentByLegacyId: async () => stored,
  upsertConvexDocumentByLegacyId: (...args: unknown[]) => upsert(...args),
  patchConvexDocumentByLegacyId: (...args: unknown[]) => patch(...args),
  deleteConvexDocumentByLegacyId: vi.fn(),
}))

import { POST } from './route'
import { PUT } from './[id]/route'

const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/patients', { method, body: JSON.stringify(body) })
const create = (body: object) => POST(request('POST', { first_name: 'Ana', last_name: 'Luz', ...body }))
const update = (body: object) => PUT(request('PUT', body), { params: { id: 'p1' } })

// What the form sends when a field is empty
const EMPTY = { campaign_id: '', referred_by_patient_id: '', platform_id: '', acquisition_type: '' }

beforeEach(() => {
  upsert.mockClear()
  patch.mockClear()
  stored = { id: 'p1', clinic_id: 'a', first_name: 'Ana', last_name: 'Luz', campaign_id: 'old' }
})

describe('patient origin routes', () => {
  it('creates an organic patient with its platform', async () => {
    const response = await create({ ...EMPTY, acquisition_type: 'organic', platform_id: 'fb' })
    expect(response.status).toBe(200)
    expect(upsert.mock.calls[0][2]).toMatchObject({ acquisition_type: 'organic', platform_id: 'fb' })
  })

  it('creates a direct patient as direct, and an untouched one without origin', async () => {
    await create({ ...EMPTY, acquisition_type: 'direct' })
    expect(upsert.mock.calls[0][2]).toMatchObject({ acquisition_type: 'direct' })
    await create(EMPTY)
    expect(upsert.mock.calls[1][2]).not.toHaveProperty('acquisition_type')
  })

  it('replaces the previous origin on edit', async () => {
    await update({ ...EMPTY, acquisition_type: 'organic', platform_id: 'fb' })
    expect(patch.mock.calls[0][2]).toMatchObject({
      acquisition_type: 'organic',
      platform_id: 'fb',
      campaign_id: null,
      referred_by_patient_id: null,
    })
  })

  it('keeps the origin when only other data changes', async () => {
    await update({ ...EMPTY, phone: '555' })
    const saved = patch.mock.calls[0][2] as object
    expect(saved).toMatchObject({ phone: '555' })
    for (const field of Object.keys(EMPTY)) expect(saved).not.toHaveProperty(field)
  })

  it('keeps both details of an older record when only other data changes', async () => {
    await update({ ...EMPTY, campaign_id: 'old', referred_by_patient_id: 'p2', phone: '555' })
    expect(patch.mock.calls[0][2]).toMatchObject({ campaign_id: 'old', referred_by_patient_id: 'p2' })
  })

  it('rejects an unknown origin', async () => {
    expect((await create({ acquisition_type: 'tv' })).status).toBe(400)
    expect((await update({ acquisition_type: 'tv' })).status).toBe(400)
    expect(upsert).not.toHaveBeenCalled()
    expect(patch).not.toHaveBeenCalled()
  })
})
