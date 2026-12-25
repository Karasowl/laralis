// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>

const tables: Record<string, Row[]> = {}
let denied: string[] = []

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({
  // Without a clinic in the request it is the one of the cookie
  resolveClinicContext: async ({ requestedClinicId }: { requestedClinicId?: string | null }) =>
    ({ clinicId: requestedClinicId || 'a', userId: 'u' }),
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    denied.includes(permission) ? new Response(null, { status: 403 }) : null,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldCompareConvexData: () => false,
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async (table: string, clinicId: string, limit = 10000) =>
    (tables[table] ?? []).filter((row) => row.clinic_id === clinicId).slice(0, limit),
  listConvexTable: async (table: string) => tables[table] ?? [],
  getConvexDocumentByLegacyId: async (table: string, id: string) => (tables[table] ?? []).find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (table: string, id: string, row: Row) => {
    const existing = (tables[table] ??= []).find((candidate) => candidate.id === id)
    if (existing) Object.assign(existing, row)
    else tables[table].push(row)
  },
  patchConvexDocumentByLegacyId: async (table: string, id: string, patch: Row) => {
    Object.assign((tables[table] ?? []).find((row) => row.id === id) ?? {}, patch)
  },
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => {
    tables[table] = (tables[table] ?? []).filter((row) => row.id !== id)
  },
}))

import { GET, POST } from './route'
import { DELETE, PUT } from './[id]/route'

const request = (method: string, body?: unknown, query = '') =>
  new NextRequest(`http://localhost/api/patients${query}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })
const list = async (query = '') => (await (await GET(request('GET', undefined, query))).json()).data as Row[]
const create = (body: object) => POST(request('POST', body))
const update = (id: string, body: object) => PUT(request('PUT', body), { params: { id } })
const remove = (id: string, query = '') => DELETE(request('DELETE', undefined, query), { params: { id } })
const saved = (id: string) => tables.patients.find((row) => row.id === id)

const patient = (id: string, extra: Row = {}): Row => ({ id, clinic_id: 'a', first_name: 'Ana', last_name: id, ...extra })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  denied = []
  for (const table of Object.keys(tables)) delete tables[table]
  tables.patients = [patient('p1', { phone: '7221234567', notes: 'Alergia', email: 'ana@demo.test' })]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('registering a patient', () => {
  const form = { first_name: 'Eva', last_name: 'Sol', request_id: '55555555-5555-4555-8555-555555555555' }

  it('saves one patient when the same form is sent again', async () => {
    expect((await create(form)).status).toBe(200)
    const again = await create({ ...form, phone: '7221234567' })

    expect(again.status).toBe(200)
    expect(tables.patients).toHaveLength(2)
    expect(saved((await again.json()).data.id)).toMatchObject({ first_name: 'Eva', phone: '7221234567' })
    expect(tables.patients[1]).not.toHaveProperty('request_id')
  })

  it('takes away the origin and the day that were cleared before the form was sent again', async () => {
    tables.marketing_campaigns = [{ id: 'spring', clinic_id: 'a', name: 'Primavera' }]
    await create({ ...form, acquisition_type: 'campaign', campaign_id: 'spring', first_visit_date: '2026-06-01' })
    expect(tables.patients[1]).toMatchObject({ acquisition_type: 'campaign', campaign_id: 'spring', acquisition_date: '2026-06-01' })

    await create({ ...form, acquisition_type: '', campaign_id: '', first_visit_date: '' })

    expect(tables.patients[1]).toMatchObject({ acquisition_type: null, campaign_id: null, first_visit_date: null, acquisition_date: null })
  })

  it('does not undo what somebody changed before the form was sent again', async () => {
    const { data } = await (await create(form)).json()
    vi.setSystemTime(new Date('2026-06-10T18:05:00Z'))
    await update(data.id, { phone: '7221234567' })

    const again = await create({ ...form, phone: '' })

    expect(again.status).toBe(409)
    expect(await again.json()).toMatchObject({ code: 'already_saved' })
    expect(saved(data.id)).toMatchObject({ phone: '7221234567' })
  })

  describe('with the name of another one', () => {
    const another = { first_name: 'eva', last_name: 'Sól', request_id: '66666666-6666-4666-8666-666666666666' }

    it('says who has it, with the phone, and saves it once it is somebody else', async () => {
      await create({ ...form, phone: '7221234567' })
      const refused = await create(another)

      expect(refused.status).toBe(409)
      expect(await refused.json()).toMatchObject({
        code: 'DUPLICATE_PATIENT_NAME',
        data: { name: 'Eva Sol', same_name: [{ name: 'Eva Sol', phone: '7221234567' }] },
      })
      expect(tables.patients).toHaveLength(2)

      // A second touch, or a try whose answer got lost, is still the same patient
      for (const _try of [1, 2]) expect((await create({ ...another, allow_same_name: true })).status).toBe(200)
      expect(tables.patients).toHaveLength(3)
      expect(tables.patients[2]).toMatchObject({ first_name: 'eva', last_name: 'Sól' })
      expect(tables.patients[2]).not.toHaveProperty('allow_same_name')
    })

    it('shows everybody who shares it, also without a phone', async () => {
      tables.patients = [patient('p1', { last_name: 'Luz', phone: '7221234567' }), patient('p2', { last_name: 'Luz' })]
      const { data } = await (await create({ first_name: 'Ana', last_name: 'Luz' })).json()

      expect(data.same_name).toEqual([{ name: 'Ana Luz', phone: '7221234567' }, { name: 'Ana Luz', phone: '' }])
    })

    it('does not give the phones to who may not see the patients', async () => {
      await create({ ...form, phone: '7221234567' })
      denied = ['patients.view']
      const { data } = await (await create(another)).json()

      expect(data).toEqual({ name: 'Eva Sol', same_name: [{ name: 'Eva Sol', phone: '' }] })
    })

    it.each([undefined, false, 'true', 1])('is only saved when it says so: %j', async (allow_same_name) => {
      await create(form)
      expect((await create({ ...another, allow_same_name })).status).toBe(409)
    })

    it('does not save the email of somebody else, even so', async () => {
      const refused = await create({ ...another, email: 'ana@demo.test', allow_same_name: true })

      expect(refused.status).toBe(409)
      expect(await refused.json()).toMatchObject({ code: 'DUPLICATE_PATIENT_EMAIL' })
      expect(tables.patients).toHaveLength(1)
    })

    it('tells whose email it is only to who may see the patients', async () => {
      await create({ ...form, email: 'eva@demo.test' })
      const taken = { first_name: 'Otra', last_name: 'Persona', email: 'eva@demo.test' }

      expect((await (await create(taken)).json()).data).toEqual({ name: 'Eva Sol', email: 'eva@demo.test' })
      denied = ['patients.view']
      expect((await (await create(taken)).json()).data).toEqual({ name: '', email: 'eva@demo.test' })
    })
  })
})

describe('a request that is not a form', () => {
  it.each([null, 'texto', [], { first_name: 'Eva', last_name: 'Sol', email: 5 }])('is refused, not a failure: %j', async (body) => {
    expect((await POST(request('POST', body))).status).toBe(400)
    expect((await PUT(request('PUT', body), { params: { id: 'p1' } })).status).toBe(400)
    expect(tables.patients).toEqual([patient('p1', { phone: '7221234567', notes: 'Alergia', email: 'ana@demo.test' })])
  })
})

describe('editing a patient', () => {
  it('clears a phone, an email or a note', async () => {
    const response = await update('p1', { phone: '', email: '', notes: '' })
    expect(response.status).toBe(200)
    expect(saved('p1')).toMatchObject({ phone: null, email: null, notes: null, first_name: 'Ana' })
  })

  it('does not erase the note that somebody else wrote with the form open', async () => {
    await update('p1', { notes: 'Alergia a la penicilina', seen: [{ notes: 'Alergia' }] })

    const mine = { phone: '7220000000', notes: 'Alergia. Llega tarde' }
    const refused = await update('p1', { ...mine, seen: [{ notes: 'Alergia' }] })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toMatchObject({ code: 'changed_meanwhile', changed: { notes: 'Alergia a la penicilina' } })
    expect(saved('p1')).toMatchObject({ phone: '7221234567', notes: 'Alergia a la penicilina' })

    // After looking at it, they decide what stays
    expect((await update('p1', { ...mine, seen: [{ notes: 'Alergia a la penicilina' }] })).status).toBe(200)
    expect(saved('p1')).toMatchObject(mine)
    expect(saved('p1')).not.toHaveProperty('seen')
  })

  it('refuses to clear the name and says which field is wrong', async () => {
    const response = await update('p1', { first_name: ' ' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'invalid_data', field: 'first_name' })
    expect(saved('p1')).toMatchObject({ first_name: 'Ana' })
  })

  it('refuses a date that is not a date', async () => {
    expect((await update('p1', { birth_date: 'hola' })).status).toBe(400)
    expect((await create({ first_name: 'Eva', last_name: 'Sol', birth_date: 'hola' })).status).toBe(400)
    expect(tables.patients).toHaveLength(1)
  })

  it('refuses a first visit that is still to come, and corrects the phone of an old record that has it', async () => {
    const refused = await update('p1', { first_visit_date: '2026-07-10' })
    expect(await refused.json()).toMatchObject({ code: 'invalid_data', field: 'first_visit_date' })
    expect((await create({ first_name: 'Eva', last_name: 'Sol', first_visit_date: '2026-07-10' })).status).toBe(400)
    expect(tables.patients).toHaveLength(1)

    Object.assign(saved('p1')!, { first_visit_date: '2026-07-10' })
    expect((await update('p1', { phone: '7220000000' })).status).toBe(200)
    expect(saved('p1')).toMatchObject({ first_visit_date: '2026-07-10', phone: '7220000000' })
  })

  it('edits a patient that already shared its name with another', async () => {
    tables.patients.push(patient('p2', { last_name: 'p1' }))
    expect((await update('p2', { first_name: 'Ana', last_name: 'p1', phone: '555' })).status).toBe(200)
    expect(saved('p2')).toMatchObject({ phone: '555' })
  })

  it('refuses the name or the email of another patient', async () => {
    tables.patients.push(patient('p2'))
    const byName = await update('p2', { last_name: 'P1' })
    expect(byName.status).toBe(409)
    expect(await byName.json()).toMatchObject({
      code: 'DUPLICATE_PATIENT_NAME',
      data: { name: 'Ana p1', same_name: [{ name: 'Ana p1', phone: '7221234567' }] },
    })
    expect(saved('p2')).toMatchObject({ last_name: 'p2' })
    expect(await (await update('p2', { email: 'ANA@demo.test' })).json()).toMatchObject({ code: 'DUPLICATE_PATIENT_EMAIL' })
  })

  it('takes the name of another patient once it is somebody else, but not their email', async () => {
    tables.patients.push(patient('p2'))
    const both = await update('p2', { last_name: 'p1', email: 'ana@demo.test', allow_same_name: true })
    expect(await both.json()).toMatchObject({ code: 'DUPLICATE_PATIENT_EMAIL' })
    expect(saved('p2')).toMatchObject({ last_name: 'p2' })

    expect((await update('p2', { last_name: 'p1', allow_same_name: true })).status).toBe(200)
    expect(saved('p2')).toMatchObject({ last_name: 'p1' })
    expect(saved('p2')).not.toHaveProperty('allow_same_name')
  })

  it('finds the repeated name among more than 500 patients', async () => {
    tables.patients = Array.from({ length: 620 }, (_, index) => patient(`p${index}`))
    expect((await create({ first_name: 'ana', last_name: 'P610' })).status).toBe(409)
    expect(await list()).toHaveLength(620)
  })

  it('moves the arrival date with the first visit unless somebody recorded another one', async () => {
    tables.patients = [
      patient('p1', { first_visit_date: '2026-01-10', acquisition_date: '2026-01-10' }),
      patient('p2', { first_visit_date: '2026-01-10', acquisition_date: '2025-12-01' }),
    ]
    await update('p1', { first_visit_date: '2026-01-12' })
    await update('p2', { first_visit_date: '2026-01-12' })
    expect(saved('p1')).toMatchObject({ first_visit_date: '2026-01-12', acquisition_date: '2026-01-12' })
    expect(saved('p2')).toMatchObject({ first_visit_date: '2026-01-12', acquisition_date: '2025-12-01' })
  })

  it('does not let a patient refer themselves', async () => {
    expect((await update('p1', { acquisition_type: 'referral', referred_by_patient_id: 'p1' })).status).toBe(400)
  })
})

describe('where a patient came from', () => {
  const form = { first_name: 'Eva', last_name: 'Sol' }

  beforeEach(() => {
    tables.patients.push(patient('other', { clinic_id: 'b' }))
    tables.marketing_campaigns = [{ id: 'mine', clinic_id: 'a' }, { id: 'theirs', clinic_id: 'b' }]
    tables.patient_sources = [{ id: 'mine', clinic_id: 'a' }, { id: 'theirs', clinic_id: 'b' }]
  })

  it('refuses a source of another clinic', async () => {
    const refused = await create({ ...form, source_id: 'theirs' })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ code: 'invalid_data', field: 'source_id' })
    expect((await update('p1', { source_id: 'theirs' })).status).toBe(400)
    expect((await update('p1', { source_id: 'mine' })).status).toBe(200)
    expect(saved('p1')).toMatchObject({ source_id: 'mine' })
  })

  it('says which field is wrong when the origin is not an id', async () => {
    const response = await update('p1', { acquisition_type: 'campaign', campaign_id: 5 })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ field: 'campaign_id' })
  })

  it('refuses a campaign or a patient of another clinic', async () => {
    const campaign = await create({ ...form, acquisition_type: 'campaign', campaign_id: 'theirs' })
    expect(campaign.status).toBe(400)
    expect(await campaign.json()).toMatchObject({ code: 'invalid_data', field: 'campaign_id' })
    expect((await create({ ...form, acquisition_type: 'referral', referred_by_patient_id: 'other' })).status).toBe(400)
    expect((await update('p1', { acquisition_type: 'campaign', campaign_id: 'theirs' })).status).toBe(400)
    expect(saved('p1')).not.toHaveProperty('campaign_id')

    expect((await create({ ...form, acquisition_type: 'campaign', campaign_id: 'mine' })).status).toBe(200)
  })

  it('still saves the rest when the campaign was deleted', async () => {
    const edited = await update('p1', { phone: '7229876543', acquisition_type: 'campaign', campaign_id: 'deleted' })
    expect(edited.status).toBe(200)
    expect(saved('p1')).toMatchObject({ phone: '7229876543' })
  })
})

describe('deleting a patient', () => {
  it('does not touch patients of another clinic', async () => {
    tables.patients.push(patient('other', { clinic_id: 'b' }))
    expect((await remove('other')).status).toBe(404)
    expect(saved('other')).toBeDefined()
  })

  it('deletes in the clinic of the screen when another tab opened a different one', async () => {
    tables.patients.push(patient('other', { clinic_id: 'b' }))
    expect((await remove('other', '?clinicId=b')).status).toBe(200)
    expect(saved('other')).toBeUndefined()
  })

  it('counts the treatments and prescriptions that would be left without a patient', async () => {
    tables.treatments = Array.from({ length: 7 }, (_, index) => ({ id: `t${index}`, clinic_id: 'a', patient_id: 'p1' }))
    tables.prescriptions = [{ id: 'r1', clinic_id: 'a', patient_id: 'p1' }]
    const response = await remove('p1')
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: 'patient_in_use', records: { treatments: 7, prescriptions: 1 } })
    expect(saved('p1')).toBeDefined()
  })

  it('deletes a patient without records', async () => {
    expect((await remove('p1')).status).toBe(200)
    expect(saved('p1')).toBeUndefined()
  })
})

describe('listing patients', () => {
  beforeEach(() => {
    tables.treatments = [
      { id: 't1', clinic_id: 'a', patient_id: 'p1', status: 'completed', treatment_date: '2026-12-01', price_cents: 50000, pending_balance_cents: 10000 },
    ]
  })

  it('brings what each one did and owes when it is asked for', async () => {
    expect((await list('?include_activity=true'))[0].activity).toEqual({
      treatments: 1, visits: 1, spent_cents: 50000, paid_cents: 40000, balance_cents: 10000, booked_cents: 0,
    })
    expect((await list())[0]).not.toHaveProperty('activity')
  })

  it('sends its own screen only what it uses, and the others the whole record', async () => {
    const campaign = { id: 'spring', clinic_id: 'a', name: 'Primavera', budget_cents: 500000 }
    const whole = patient('p1', { phone: '7221234567', acquisition_type: 'campaign', campaign_id: 'spring', source_id: 's1', created_at: '2026-06-01' })
    tables.patients = [whole]
    tables.marketing_campaigns = [campaign]
    tables.patient_sources = [{ id: 's1', clinic_id: 'a', name: 'facebook' }]
    const others = { ...whole, source: tables.patient_sources[0], campaign, platform: null, referred_by: null }

    const own = {
      id: 'p1', first_name: 'Ana', last_name: 'p1', phone: '7221234567', acquisition_type: 'campaign', campaign_id: 'spring',
      campaign: { id: 'spring', name: 'Primavera' }, platform: null, referred_by: null,
    }
    expect(await list('?include_activity=true')).toEqual([{ ...own, activity: expect.any(Object) }])
    expect(await list()).toEqual([others])

    denied = ['treatments.view']
    expect(await list('?include_activity=true')).toEqual([own])
  })

  it('keeps the money away from who cannot see treatments', async () => {
    denied = ['treatments.view']
    expect((await list('?include_activity=true'))[0]).not.toHaveProperty('activity')
  })
})
