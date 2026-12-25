// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const OPEN_CLINIC = '11111111-1111-4111-8111-111111111111'
const OTHER_TAB_CLINIC = '22222222-2222-4222-8222-222222222222'

type Row = Record<string, any>
let assets: Row[] = []
let clinics: Record<string, Row> = {}
let denied: string | null = null
let signedIn = true
const askedPermissions: string[] = []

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
vi.mock('@/lib/permissions/check', () => {
  const allowed = (permission: string) => { askedPermissions.push(permission); return permission !== denied }
  return {
    userHasPermission: async (_user: string, _clinic: string, permission: string) => allowed(permission),
    forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
      allowed(permission) ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
  }
})
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (_table: string, clinicId: string, limit = 10000) =>
    assets.filter((row) => row.clinic_id === clinicId).slice(0, limit),
  getConvexDocumentByLegacyId: async (table: string, id: string) =>
    table === 'clinics' ? { id, workspace_id: 'w', ...clinics[id] } : assets.find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (_table: string, _id: string, row: Row) => { assets.push({ ...row }) },
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    if (table === 'clinics') clinics[id] = { ...clinics[id], ...patch }
    else Object.assign(assets.find((row) => row.id === id)!, patch)
  },
  deleteConvexDocumentByLegacyId: async (_table: string, id: string) => {
    assets = assets.filter((row) => row.id !== id)
  },
}))

import { GET as LIST, POST } from './route'
import { DELETE, PUT } from './[id]/route'
import { GET as SUMMARY } from './summary/route'
import { POST as OWNS_NO_EQUIPMENT } from '../setup/equipment/route'

const send = (path: string, method = 'GET', body?: object) =>
  new NextRequest(`http://localhost/api/assets${path}`, { method, body: body && JSON.stringify(body) })
const list = async (query = '') => (await (await LIST(send(`?clinicId=${OPEN_CLINIC}${query}`))).json()).data as Row[]
const summary = async () => (await (await SUMMARY(send(`/summary?clinicId=${OPEN_CLINIC}`))).json()).data

const CHAIR = { name: 'Sillón', purchase_price_pesos: 96000, depreciation_months: 60 }
const create = async (body: object) => {
  const response = await POST(send('', 'POST', { clinic_id: OPEN_CLINIC, ...body }))
  return { status: response.status, json: await response.json() }
}
const edit = async (id: string, body: object) => {
  const response = await PUT(send(`/${id}`, 'PUT', { clinic_id: OPEN_CLINIC, ...body }))
  return { status: response.status, json: await response.json() }
}

// How the expenses screen stored an asset: other names and the useful life in years
const FROM_EXPENSE = {
  id: 'old',
  clinic_id: OPEN_CLINIC,
  name: 'Autoclave',
  acquisition_cost_cents: 2400000,
  useful_life_years: 5,
  acquisition_date: '2026-12-01',
  created_at: '2026-12-01T00:00:00.000Z',
}

beforeEach(() => {
  signedIn = true
  assets = []
  clinics = {}
  denied = null
  askedPermissions.length = 0
})

it('refuses a name that would not leave room for anything else on the screen', async () => {
  expect(await create({ ...CHAIR, name: 'a'.repeat(201) })).toMatchObject({ status: 400, json: { message: 't:assets.validation.name_long' } })
  expect((await create({ ...CHAIR, name: 'a'.repeat(200) })).status).toBe(201)
})

describe('the day an asset was bought', () => {
  it.each(['2026-02-31', '2026-13-45', '31/02/2026', 'mañana'])('refuses %s, which is not in the calendar', async (purchase_date) => {
    expect((await create({ ...CHAIR, purchase_date })).status).toBe(400)
    expect(assets).toEqual([])
  })

  it('may be missing', async () => {
    for (const purchase_date of [undefined, null, '2026-01-31']) expect((await create({ ...CHAIR, purchase_date })).status).toBe(201)
    expect(assets.map((row) => row.purchase_date ?? null)).toEqual([null, null, '2026-01-31'])
  })
})

describe('assets saved from an expense', () => {
  beforeEach(() => { assets = [{ ...FROM_EXPENSE }] })

  it('are listed with their price, months and date', async () => {
    expect((await list())[0]).toMatchObject({
      purchase_price_cents: 2400000,
      depreciation_months: 60,
      purchase_date: '2026-12-01',
    })
  })

  it('count in the monthly depreciation', async () => {
    assets.push({ id: 'chair', clinic_id: OPEN_CLINIC, name: 'Sillón', purchase_price_cents: 9600000, depreciation_months: 60 })
    expect(await summary()).toEqual({
      monthly_depreciation_cents: 40000 + 160000,
      total_investment_cents: 12000000,
      asset_count: 2,
      average_depreciation_months: 60,
      minimal_asset_present: true,
      no_own_equipment: false,
    })
  })

  it('do not lower the average life while their months are unknown', async () => {
    assets.push({ id: 'chair', clinic_id: OPEN_CLINIC, name: 'Sillón', purchase_price_cents: 9600000 })
    expect(await summary()).toMatchObject({ asset_count: 2, average_depreciation_months: 60 })
  })

  it('are not rewritten by reading them, and an edit wins over the old fields', async () => {
    await list()
    await summary()
    expect(assets[0]).toEqual(FROM_EXPENSE)

    await edit('old', { name: 'Autoclave', purchase_price_pesos: 12000, depreciation_months: 24, purchase_date: null })
    expect((await list())[0]).toMatchObject({ purchase_price_cents: 1200000, depreciation_months: 24, purchase_date: null })
    expect((await summary()).monthly_depreciation_cents).toBe(50000)
  })

  it('get the names that every screen reads when only one of their figures is corrected', async () => {
    await edit('old', { purchase_price_pesos: 30000 })
    expect(assets[0]).toMatchObject({ purchase_price_cents: 3000000, depreciation_months: 60 })

    assets = [{ ...FROM_EXPENSE }]
    await edit('old', { depreciation_months: 48 })
    expect(assets[0]).toMatchObject({ purchase_price_cents: 2400000, depreciation_months: 48 })

    assets = [{ id: 'old', clinic_id: OPEN_CLINIC, name: 'Autoclave' }]
    await edit('old', { purchase_price_pesos: 30000 })
    expect(assets[0]).not.toHaveProperty('depreciation_months')
  })
})

describe('two devices with the same asset', () => {
  it('keep each their own correction', async () => {
    assets = [{ id: 'chair', clinic_id: OPEN_CLINIC, name: 'Sillón', category: 'Dental', purchase_price_cents: 9600000, depreciation_months: 60, purchase_date: '2026-01-15' }]
    expect((await edit('chair', { purchase_price_pesos: 90000 })).status).toBe(200)
    expect((await edit('chair', { name: 'Sillón uno' })).json.data).toMatchObject({ name: 'Sillón uno', purchase_price_cents: 9000000 })
    expect((await edit('chair', { depreciation_months: 36 })).status).toBe(200)
    expect(assets[0]).toMatchObject({
      name: 'Sillón uno', category: 'Dental', purchase_price_cents: 9000000, depreciation_months: 36, depreciation_years: 3, purchase_date: '2026-01-15',
    })
    expect((await edit('chair', { name: '' })).status).toBe(400)
  })
})

describe('assets that are still to be bought, or that already lasted what they had to', () => {
  const stored = (id: string, purchase_date: string) =>
    ({ id, clinic_id: OPEN_CLINIC, name: id, purchase_price_cents: 6000000, depreciation_months: 60, purchase_date })

  it('add from the month of the purchase, and go on adding after their useful life', async () => {
    assets = [stored('next chair', '2999-03-01')]
    expect(await summary()).toMatchObject({ monthly_depreciation_cents: 0, total_investment_cents: 6000000, minimal_asset_present: true })
    assets.push(stored('first chair', '2001-01-01'))
    expect(await summary()).toMatchObject({ monthly_depreciation_cents: 100000, asset_count: 2 })
  })
})

describe('a clinic that owns no equipment', () => {
  const ownsNoEquipment = async () => (await OWNS_NO_EQUIPMENT(send(`?clinicId=${OPEN_CLINIC}`, 'POST'))).status

  it('says it once in the guide, and it is remembered for that clinic only', async () => {
    expect((await summary()).no_own_equipment).toBe(false)
    expect(await ownsNoEquipment()).toBe(200)
    expect(await summary()).toMatchObject({ no_own_equipment: true, asset_count: 0, monthly_depreciation_cents: 0, minimal_asset_present: false })
    const other = await SUMMARY(send(`/summary?clinicId=${OTHER_TAB_CLINIC}`))
    expect((await other.json()).data.no_own_equipment).toBe(false)
  })

  it('stops saying it when it buys its first asset', async () => {
    await ownsNoEquipment()
    expect((await create(CHAIR)).status).toBe(201)
    expect(await summary()).toMatchObject({ no_own_equipment: false, asset_count: 1, monthly_depreciation_cents: 160000 })
  })

  it('is only answered by who can add assets', async () => {
    denied = 'assets.create'
    expect(await ownsNoEquipment()).toBe(403)
    signedIn = false
    expect(await ownsNoEquipment()).toBe(401)
    expect(clinics).toEqual({})
  })
})

describe('assets list', () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => ({
    id: `a${index}`,
    clinic_id: OPEN_CLINIC,
    name: `Equipo ${index}`,
    purchase_price_cents: 120000,
    depreciation_months: 12,
  }))

  it('returns every asset unless a limit is asked for', async () => {
    assets = many(1200)
    expect(await list()).toHaveLength(1200)
    expect(await list('&limit=20')).toHaveLength(20)
    expect(await list('&page=2')).toHaveLength(50)
  })

  it('gives numbers even when the import left texts or nothing', async () => {
    assets = [
      { id: 'text', clinic_id: OPEN_CLINIC, name: 'Texto', purchase_price_cents: '120000', depreciation_months: '12' },
      { id: 'empty', clinic_id: OPEN_CLINIC, name: 'Vacío' },
    ]
    const rows = await list()
    expect(rows.map((row) => [row.purchase_price_cents, row.depreciation_months])).toEqual([[120000, 12], [0, 0]])
    expect(await summary()).toMatchObject({ monthly_depreciation_cents: 10000, total_investment_cents: 120000 })
  })
})

describe('create an asset', () => {
  it('stores what the initial setup and the export need', async () => {
    const { status } = await create({ ...CHAIR, name: '  Sillón  ' })
    expect(status).toBe(201)
    expect(assets[0]).toMatchObject({
      clinic_id: OPEN_CLINIC,
      name: 'Sillón',
      purchase_price_cents: 9600000,
      depreciation_months: 60,
      depreciation_years: 5,
      is_active: true,
      disposal_value_cents: null,
    })
  })

  it('says in the language of the person that the session ended', async () => {
    signedIn = false
    expect(await create(CHAIR)).toMatchObject({ status: 401, json: { message: 't:sessionError' } })
    expect(assets).toHaveLength(0)
  })

  it('is not stored twice when its answer got lost and the person saves again', async () => {
    const sent = { ...CHAIR, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
    expect((await create(sent)).json.data.id).toBe(sent.id)
    expect(await create(sent)).toMatchObject({ status: 200, json: { data: { id: sent.id, name: 'Sillón' } } })
    expect(assets).toHaveLength(1)
  })

  it('never writes over the asset of another clinic that has the id it receives', async () => {
    const foreign = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', clinic_id: OTHER_TAB_CLINIC, name: 'Ajeno' }
    assets = [{ ...foreign }]
    const { status, json } = await create({ ...CHAIR, id: foreign.id })
    expect(status).toBe(201)
    expect(json.data).toMatchObject({ clinic_id: OPEN_CLINIC, name: 'Sillón' })
    expect(json.data.id).not.toBe(foreign.id)
    expect(assets[0]).toEqual(foreign)
  })

  it('goes to the clinic of the screen, not to the one of another open tab', async () => {
    await create(CHAIR)
    expect(assets[0].clinic_id).toBe(OPEN_CLINIC)
  })

  it('needs the permission', async () => {
    denied = 'assets.create'
    expect(await create(CHAIR)).toMatchObject({ status: 403, json: { message: 't:description' } })
    expect(assets).toHaveLength(0)
  })

  it.each([
    ['only spaces as name', { ...CHAIR, name: '   ' }, 't:assets.validation.name'],
    ['no name', { ...CHAIR, name: undefined }, 't:assets.validation.name'],
    ['a negative price', { ...CHAIR, purchase_price_pesos: -1 }, 't:assets.validation.price'],
    ['no price', { ...CHAIR, purchase_price_pesos: undefined }, 't:assets.validation.price'],
    ['a price that does not fit', { ...CHAIR, purchase_price_pesos: 1e18 }, 't:assets.validation.price_max'],
    ['no months', { ...CHAIR, depreciation_months: undefined }, 't:assets.validation.months'],
    ['a year and a half', { ...CHAIR, depreciation_months: 18 }, 't:assets.validation.months_years'],
    ['zero months', { ...CHAIR, depreciation_months: 0 }, 't:assets.validation.months'],
  ])('rejects %s and says why', async (_case, body, message) => {
    const { status, json } = await create(body)
    expect(status).toBe(400)
    expect(json).toMatchObject({ error: message, message })
    expect(assets).toHaveLength(0)
  })
})

describe('edit and delete an asset', () => {
  beforeEach(() => {
    assets = [
      { id: 'mine', clinic_id: OPEN_CLINIC, name: 'Sillón', category: 'Mobiliario', purchase_price_cents: 9600000, depreciation_months: 60, purchase_date: '2026-01-15' },
      { id: 'other', clinic_id: '33333333-3333-4333-8333-333333333333', name: 'Ajeno', purchase_price_cents: 100, depreciation_months: 12 },
    ]
  })

  it('changes the asset of the screen even if the cookie is of another clinic', async () => {
    const { status } = await edit('mine', { ...CHAIR, name: ' Sillón nuevo ', purchase_price_pesos: 99999.99 })
    expect(status).toBe(200)
    expect(assets[0]).toMatchObject({ name: 'Sillón nuevo', purchase_price_cents: 9999999, category: 'Mobiliario', purchase_date: '2026-01-15' })
  })

  it('removes the purchase date when the person clears it', async () => {
    await edit('mine', { ...CHAIR, purchase_date: null })
    expect(assets[0].purchase_date).toBeNull()
  })

  it('never touches an asset of another clinic', async () => {
    const { status, json } = await edit('other', CHAIR)
    expect(status).toBe(404)
    expect(json.message).toBe('t:assets.messages.notFound')
    expect((await DELETE(send(`/other?clinicId=${OPEN_CLINIC}`, 'DELETE'))).status).toBe(404)
    expect(assets[1]).toMatchObject({ name: 'Ajeno', purchase_price_cents: 100 })
  })

  it('needs the permission', async () => {
    denied = 'assets.edit'
    expect(await edit('mine', CHAIR)).toMatchObject({ status: 403, json: { message: 't:description' } })
    denied = 'assets.delete'
    expect((await DELETE(send(`/mine?clinicId=${OPEN_CLINIC}`, 'DELETE'))).status).toBe(403)
    expect(assets).toHaveLength(2)
  })

  it('deletes the asset', async () => {
    expect((await DELETE(send(`/mine?clinicId=${OPEN_CLINIC}`, 'DELETE'))).status).toBe(200)
    expect(assets.map((row) => row.id)).toEqual(['other'])
  })
})
