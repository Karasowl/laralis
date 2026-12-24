// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const OPEN_CLINIC = '11111111-1111-4111-8111-111111111111'
const OTHER_TAB_CLINIC = '22222222-2222-4222-8222-222222222222'

type Row = Record<string, any>
let costs: Row[] = []
let denied: string | null = null
let signedIn = true

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => `t:${key}` }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/auth/convex-session', () => ({ getAuthBackend: () => 'convex' }))
// Where a newer withPermission reads the workspace of the clinic
vi.mock('@/lib/auth/request-access', () => ({
  getUserAccess: async () => ({ clinics: [OPEN_CLINIC, OTHER_TAB_CLINIC].map((id) => ({ id, workspace_id: 'w' })) }),
}))
// The cookie is the one of the last tab that was used
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    signedIn
      ? { clinicId: requestedClinicId || OTHER_TAB_CLINIC, userId: 'u' }
      : { error: { status: 401, message: 'Unauthorized' } },
}))
vi.mock('@/lib/permissions/check', () => ({
  userHasPermission: async (_user: string, _clinic: string, permission: string) => permission !== denied,
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    permission === denied ? Response.json({ error: 'Forbidden' }, { status: 403 }) : null,
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (_table: string, clinicId: string, limit = 10000) =>
    costs.filter((row) => row.clinic_id === clinicId).slice(0, limit),
  getConvexDocumentByLegacyId: async (table: string, id: string) =>
    table === 'clinics' ? { id, workspace_id: 'w' } : costs.find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (_table: string, _id: string, row: Row) => { costs.push({ ...row }) },
  patchConvexDocumentByLegacyId: async (_table: string, id: string, patch: Row) => {
    Object.assign(costs.find((row) => row.id === id)!, patch)
  },
  deleteConvexDocumentByLegacyId: async (_table: string, id: string) => {
    costs = costs.filter((row) => row.id !== id)
  },
}))

import { fixedCostsOfMonth } from '@/lib/calc/fixed-costs'
import { GET as LIST, POST } from './route'
import { DELETE, GET, PUT } from './[id]/route'

const send = (path: string, method = 'GET', body?: object) =>
  new NextRequest(`http://localhost/api/fixed-costs${path}`, { method, body: body && JSON.stringify(body) })
const list = async (query = '') => (await (await LIST(send(`?clinicId=${OPEN_CLINIC}${query}`))).json()).data as Row[]

const RENT = { category: 'rent', concept: 'Renta', amount_cents: 1850000 }
const create = async (body: object) => {
  const response = await POST(send('', 'POST', { clinic_id: OPEN_CLINIC, ...body }))
  return { status: response.status, json: await response.json() }
}
const edit = async (id: string, body: object) => {
  const response = await PUT(send(`/${id}`, 'PUT', { clinic_id: OPEN_CLINIC, ...body }))
  return { status: response.status, json: await response.json() }
}
const remove = (id: string) => DELETE(send(`/${id}?clinicId=${OPEN_CLINIC}`, 'DELETE'))

beforeEach(() => {
  signedIn = true
  costs = []
  denied = null
})

describe('fixed costs list', () => {
  it('returns every cost unless a limit is asked for', async () => {
    costs = Array.from({ length: 1200 }, (_, index) => ({
      id: `c${index}`, clinic_id: OPEN_CLINIC, category: index < 5 ? 'rent' : 'other', concept: `C${index}`, amount_cents: 100,
    }))
    expect(await list()).toHaveLength(1200)
    expect(await list('&limit=200')).toHaveLength(200)
    expect(await list('&page=2')).toHaveLength(50)
    expect(await list('&category=rent')).toHaveLength(5)
  })

  it('gives a number even when the import left a text or nothing', async () => {
    costs = [
      { id: 'text', clinic_id: OPEN_CLINIC, category: 'rent', concept: 'Texto', amount_cents: '1850000' },
      { id: 'empty', clinic_id: OPEN_CLINIC, category: 'rent', concept: 'Vacío' },
    ]
    expect((await list()).map((row) => row.amount_cents)).toEqual([1850000, 0])
  })
})

describe('two devices with the same fixed cost', () => {
  it('keep each their own correction', async () => {
    costs = [{ id: 'c1', clinic_id: OPEN_CLINIC, ...RENT }]
    expect((await edit('c1', { amount_cents: 1900000 })).status).toBe(200)
    expect((await edit('c1', { concept: 'Renta del local' })).json.data).toMatchObject({ amount_cents: 1900000 })
    expect(costs[0]).toMatchObject({ category: 'rent', concept: 'Renta del local', amount_cents: 1900000 })
    expect((await edit('c1', { concept: ' ' })).status).toBe(400)
  })
})

describe('create a fixed cost', () => {
  it('stores it active, so the initial setup recognizes it', async () => {
    expect((await create({ ...RENT, concept: '  Renta  ' })).status).toBe(201)
    expect(costs[0]).toMatchObject({ ...RENT, clinic_id: OPEN_CLINIC, is_active: true })
  })

  it('refuses a concept that would not leave room for anything else on the screen', async () => {
    const { status, json } = await create({ ...RENT, concept: 'a'.repeat(201) })
    expect([status, json.message]).toEqual([400, 't:fixedCosts.validation.concept_long'])
    expect((await create({ ...RENT, concept: 'a'.repeat(200) })).status).toBe(201)
  })

  it('goes to the clinic of the screen, not to the one of another open tab', async () => {
    await create(RENT)
    expect(costs[0].clinic_id).toBe(OPEN_CLINIC)
  })

  it('says in the language of the person that the session ended', async () => {
    signedIn = false
    expect(await create(RENT)).toMatchObject({ status: 401, json: { message: 't:sessionError' } })
    expect(costs).toHaveLength(0)
  })

  it('is not stored twice when its answer got lost and the person saves again', async () => {
    const sent = { ...RENT, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
    expect((await create(sent)).json.data.id).toBe(sent.id)
    expect(await create(sent)).toMatchObject({ status: 200, json: { data: { id: sent.id, concept: 'Renta' } } })
    expect(costs).toHaveLength(1)
  })

  it('never writes over the cost of another clinic that has the id it receives', async () => {
    const foreign = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', clinic_id: OTHER_TAB_CLINIC, concept: 'Ajeno' }
    costs = [{ ...foreign }]
    const { status, json } = await create({ ...RENT, id: foreign.id })
    expect(status).toBe(201)
    expect(json.data).toMatchObject({ clinic_id: OPEN_CLINIC, concept: 'Renta' })
    expect(json.data.id).not.toBe(foreign.id)
    expect(costs[0]).toEqual(foreign)
  })

  it('stores what the payment represents in a month, and the payment as it was written', async () => {
    await create({ category: 'salaries', concept: 'Asistente', amount_pesos: 1000, frequency: 'weekly' })
    await create({ category: 'insurance', concept: 'Seguro', amount_cents: 1200000, frequency: 'yearly' })
    await create({ category: 'rent', concept: 'Renta', amount_pesos: 18500.55 })
    expect(costs.map((row) => [row.amount_cents, row.frequency, row.payment_cents])).toEqual([
      [433333, 'weekly', 100000], [100000, 'yearly', 1200000], [1850055, 'monthly', 1850055],
    ])
  })

  it('counts since always, unless the person says the month', async () => {
    await create(RENT)
    await create({ ...RENT, effective_from: null })
    await create({ ...RENT, effective_from: '2024-03' })
    expect(costs.map((row) => row.effective_from)).toEqual([null, null, '2024-03'])
    expect(costs.map((row) => row.previous_amounts)).toEqual([[], [], []])
  })

  it('needs the permission', async () => {
    denied = 'fixed_costs.create'
    expect(await create(RENT)).toMatchObject({ status: 403, json: { message: 't:description' } })
    expect(costs).toHaveLength(0)
  })

  it.each([
    ['only spaces as concept', { ...RENT, concept: '   ' }, 't:fixedCosts.validation.concept'],
    ['no concept', { ...RENT, concept: undefined }, 't:fixedCosts.validation.concept'],
    ['no category', { ...RENT, category: '' }, 't:fixedCosts.validation.category'],
    ['a negative amount', { ...RENT, amount_cents: -1 }, 't:fixedCosts.validation.amount'],
    ['no amount', { ...RENT, amount_cents: undefined }, 't:fixedCosts.validation.amount'],
    ['an amount that does not fit', { ...RENT, amount_cents: 1e18 }, 't:fixedCosts.validation.amount_max'],
    ['an unknown frequency', { ...RENT, frequency: 'daily' }, 't:validation.invalid'],
    ['a month that is still to come', { ...RENT, effective_from: '2999-01' }, 't:fixedCosts.validation.effective_from'],
    ['a month that is not in the calendar', { ...RENT, effective_from: '2024-13' }, 't:fixedCosts.validation.effective_from'],
    ['a month that is not a text', { ...RENT, effective_from: 202401 }, 't:fixedCosts.validation.effective_from'],
  ])('rejects %s and says why', async (_case, body, message) => {
    const { status, json } = await create(body)
    expect(status).toBe(400)
    expect(json).toMatchObject({ error: message, message })
    expect(costs).toHaveLength(0)
  })
})

describe('a rent of 10,000 that goes up to 12,000 in December', () => {
  const OLD_RENT = { id: 'rent', clinic_id: OPEN_CLINIC, category: 'rent', concept: 'Renta', amount_cents: 1000000 }
  const planOf = (month: string) => fixedCostsOfMonth(costs, month).map((row) => row.amount_cents)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // The evening of the last day in the clinic, already January in UTC
    vi.setSystemTime(new Date('2027-01-01T02:00:00Z'))
    costs = [{ ...OLD_RENT }]
  })
  afterEach(() => void vi.useRealTimers())

  it('leaves November as it was, also when the request does not say since when', async () => {
    const { json } = await edit('rent', { amount_cents: 1200000 })
    expect(json.data).toMatchObject({ amount_cents: 1200000, effective_from: '2026-12' })
    expect([planOf('2026-01'), planOf('2026-11'), planOf('2026-12'), planOf('2027-01')]).toEqual([[1000000], [1000000], [1200000], [1200000]])
  })

  it('takes the month that the person chooses, and saving it twice is the same', async () => {
    const raise = { amount_cents: 1200000, frequency: 'monthly', effective_from: '2026-10' }
    await edit('rent', raise)
    const once = { ...costs[0] }
    await edit('rent', raise)
    expect({ ...costs[0], updated_at: '' }).toEqual({ ...once, updated_at: '' })
    expect([planOf('2026-09'), planOf('2026-10')]).toEqual([[1000000], [1200000]])
    await edit('rent', { effective_from: '2026-11' })
    expect([planOf('2026-10'), planOf('2026-11')]).toEqual([[1000000], [1200000]])
  })

  it('corrects every month when it always was that', async () => {
    await edit('rent', { amount_cents: 1200000 })
    await edit('rent', { amount_cents: 1300000, effective_from: null })
    expect(costs[0]).toMatchObject({ amount_cents: 1300000, effective_from: null, previous_amounts: [] })
  })

  it('does not start again because its name was corrected', async () => {
    await edit('rent', { concept: 'Renta del local' })
    expect(costs[0]).toEqual({ ...OLD_RENT, concept: 'Renta del local', updated_at: expect.any(String) })
  })

  it('does not accept January yet, nor a history that the request brings', async () => {
    expect((await edit('rent', { amount_cents: 1200000, effective_from: '2027-01' })).status).toBe(400)
    await edit('rent', { amount_cents: 1200000, previous_amounts: [{ from: null, amount_cents: 1 }] })
    expect(costs[0].previous_amounts).toEqual([{ from: null, amount_cents: 1000000 }])
  })

  it('goes from 10,000 to 11,000 a year in an insurance', async () => {
    costs = []
    await create({ category: 'insurance', concept: 'Seguro', amount_cents: 1000000, frequency: 'yearly' })
    await edit(costs[0].id, { amount_cents: 1100000, frequency: 'yearly', effective_from: '2026-12' })
    expect(costs[0]).toMatchObject({ amount_cents: 91667, frequency: 'yearly', payment_cents: 1100000 })
    expect([planOf('2026-11'), planOf('2026-12')]).toEqual([[83333], [91667]])
  })
})

describe('edit and delete a fixed cost', () => {
  beforeEach(() => {
    costs = [
      { id: 'mine', clinic_id: OPEN_CLINIC, ...RENT, is_active: true },
      { id: 'other', clinic_id: '33333333-3333-4333-8333-333333333333', ...RENT, concept: 'Ajeno' },
    ]
  })

  it('changes the cost of the screen even if the cookie is of another clinic', async () => {
    expect((await edit('mine', { ...RENT, concept: ' Renta nueva ', amount_cents: 1900000 })).status).toBe(200)
    expect(costs[0]).toMatchObject({ concept: 'Renta nueva', amount_cents: 1900000, is_active: true })
  })

  it('never touches a cost of another clinic', async () => {
    const { status, json } = await edit('other', { ...RENT, amount_cents: 1 })
    expect(status).toBe(404)
    expect(json.message).toBe('t:fixedCosts.messages.notFound')
    expect((await remove('other')).status).toBe(404)
    expect((await GET(send(`/other?clinicId=${OPEN_CLINIC}`))).status).toBe(404)
    expect(costs[1]).toMatchObject({ concept: 'Ajeno', amount_cents: 1850000 })
  })

  it('needs the permission', async () => {
    denied = 'fixed_costs.edit'
    expect(await edit('mine', RENT)).toMatchObject({ status: 403, json: { message: 't:description' } })
    denied = 'fixed_costs.delete'
    expect((await remove('mine')).status).toBe(403)
    expect(costs).toHaveLength(2)
  })

  it('deletes the cost', async () => {
    expect((await remove('mine')).status).toBe(200)
    expect(costs.map((row) => row.id)).toEqual(['other'])
  })
})
