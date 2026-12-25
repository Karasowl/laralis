// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { stored } from '@/tests/helpers/convex-on-tables'

type Row = Record<string, any>
let missingPermissions: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    ({ clinicId: requestedClinicId || 'c1', userId: 'u1' }),
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    missingPermissions.includes(permission) ? Response.json({ error: 'Forbidden' }, { status: 403 }) : null,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient)
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)

import { DELETE } from './[id]/route'
import { GET, POST } from './[id]/credit/route'

const REQUEST = '55555555-5555-4555-8555-555555555555'
const request = (method: string, body?: Row, query = '') =>
  new NextRequest(`http://localhost/api/patients/ana/credit${query}`, { method, body: body && JSON.stringify(body) })
const on = (id: string) => ({ params: { id } })
const read = async (response: Response) => ({ http: response.status, ...await response.json() })
const see = async (id = 'ana', query = '') => read(await GET(request('GET', undefined, query), on(id)))
const giveBack = async (amount_cents: unknown, expected_balance_cents: unknown = 100000, extra: Row = {}, id = 'ana') =>
  read(await POST(request('POST', { amount_cents, expected_balance_cents, ...extra }), on(id)))
const remove = async (id = 'ana') => read(await DELETE(request('DELETE'), on(id)))
const credit = (patient = 'ana') => stored.patient_credits
  .filter((row) => row.patient_id === patient && row.clinic_id === 'c1')
  .reduce((total, row) => total + row.amount_cents, 0)

const movement = (id: string, amount_cents: number, extra: Row = {}): Row => ({
  id, clinic_id: 'c1', patient_id: 'ana', treatment_id: null, kind: 'cancelled', note: null, amount_cents,
  created_by: 'u1', created_at: `2026-06-0${id}T18:00:00.000Z`, ...extra,
})

beforeEach(() => {
  for (const table of Object.keys(stored)) delete stored[table]
  missingPermissions = []
  stored.patients = [{ id: 'ana', clinic_id: 'c1' }, { id: 'luis', clinic_id: 'c1' }, { id: 'eva', clinic_id: 'c2' }]
  stored.services = [{ id: 's1', clinic_id: 'c1', name: 'Limpieza' }]
  stored.treatments = []
  stored.patient_credits = [
    movement('1', 160000, { treatment_id: 't1' }),
    movement('3', 5000, { patient_id: 'luis' }),
    movement('2', -60000, { kind: 'used', treatment_id: 'gone' }),
    movement('4', 900000, { clinic_id: 'c2' }),
  ]
})

describe('seeing the credit of a patient', () => {
  it('brings what adds up to it, the newest first and with its treatment', async () => {
    stored.treatments = [{ id: 't1', clinic_id: 'c1', patient_id: 'ana', service_id: 's1', treatment_date: '2026-05-30' }]
    expect(await see()).toEqual({
      http: 200,
      data: {
        balance_cents: 100000,
        movements: [
          { id: '2', amount_cents: -60000, kind: 'used', note: null, created_at: '2026-06-02T18:00:00.000Z', treatment: null },
          {
            id: '1', amount_cents: 160000, kind: 'cancelled', note: null, created_at: '2026-06-01T18:00:00.000Z',
            treatment: { date: '2026-05-30', service: 'Limpieza' },
          },
        ],
      },
    })
  })

  it('is empty for who never had any', async () => {
    expect(await see('eva')).toMatchObject({ data: { balance_cents: 0, movements: [] } })
  })

  it('is kept away from who may not see the treatments', async () => {
    missingPermissions = ['treatments.view']
    expect(await see()).toMatchObject({ http: 403 })
  })
})

describe('giving it back', () => {
  it('takes a part, and then the rest', async () => {
    expect(await giveBack(40000)).toMatchObject({ http: 200, data: { balance_cents: 60000 } })
    expect(stored.patient_credits[4]).toMatchObject({
      clinic_id: 'c1', patient_id: 'ana', treatment_id: null, kind: 'returned', amount_cents: -40000, created_by: 'u1',
    })
    expect(await giveBack(60000, 60000)).toMatchObject({ http: 200, data: { balance_cents: 0 } })
    expect(await giveBack(1, 0)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 0 })
    expect(credit('luis')).toBe(5000)
  })

  it('takes nothing when it is more than there is, or not what is on screen', async () => {
    expect(await giveBack(100001)).toMatchObject({ http: 409, code: 'not_enough_credit', credit_cents: 100000 })
    expect(await giveBack(40000, 160000)).toMatchObject({ http: 409, code: 'credit_changed', credit_cents: 100000 })
    for (const wrong of [0, -500, '', null, 10.5, undefined]) expect((await giveBack(wrong)).http).toBe(400)
    expect((await giveBack(500, null)).http).toBe(400)
    expect(credit()).toBe(100000)
  })

  it('is written once when it is touched twice or its answer gets lost', async () => {
    const send = () => giveBack(40000, 100000, { request_id: REQUEST })
    const answers = await Promise.all([send(), send()])
    expect(answers.map(({ http }) => http)).toEqual([200, 200])
    expect(await send()).toMatchObject({ http: 200, data: { balance_cents: 60000 } })
    expect(credit()).toBe(60000)
  })

  it('is for who may charge, and for the patients of the clinic', async () => {
    expect(await giveBack(500, 0, {}, 'eva')).toMatchObject({ http: 404, code: 'patient_not_found' })
    missingPermissions = ['treatments.mark_paid']
    expect(await giveBack(500)).toMatchObject({ http: 403 })
    expect(credit()).toBe(100000)
  })
})

describe('deleting a patient', () => {
  it('waits until they get their money back, and takes the movements with them', async () => {
    expect(await remove()).toMatchObject({ http: 409, code: 'patient_has_credit', credit_cents: 100000 })
    expect(stored.patients).toHaveLength(3)

    await giveBack(100000)
    expect(await remove()).toMatchObject({ http: 200 })
    expect(stored.patients.map(({ id }) => id)).toEqual(['luis', 'eva'])
    expect(stored.patient_credits.map(({ id }) => id)).toEqual(['3', '4'])
  })
})
