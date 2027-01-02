// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { database, findRow, resetDatabase, seed } from './memory-database'
import { currentItems, type Row } from './prescription-rules'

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
vi.mock('@/lib/convex/server', async () => (await import('./memory-database')).convexServer)

import { POST } from './route'
import { DELETE, GET, PUT } from './[id]/route'

const uuid = (last: number) => `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`
const ANA = uuid(1)
const LUIS = uuid(2)
const STRANGER = uuid(3)
const RX = uuid(10)

const request = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/api/prescriptions', { method, body: body === undefined ? undefined : JSON.stringify(body) })
const create = (body: unknown) => POST(request('POST', body))
const update = (body: unknown, id = RX) => PUT(request('PUT', body), { params: Promise.resolve({ id }) })
const cancel = (id = RX) => DELETE(request('DELETE'), { params: Promise.resolve({ id }) })
const answer = async (response: Response) => ({ status: response.status, ...(await response.json()) })

const item = (name: string, extra: Row = {}) => ({
  medication_name: name, dosage: '1 tableta', frequency: 'Cada 8 horas', ...extra,
})
const prescription = (extra: Row = {}) => ({
  patient_id: ANA, prescription_date: '2026-12-23', prescriber_name: 'Dra. Uno', items: [item('Ibuprofeno')], ...extra,
})
const saved = (id = RX) => findRow('prescriptions', id) as Row
/** The ones the prescription has, whatever else was left in the table */
const medicines = (id = RX) =>
  currentItems(saved(id), database.tables.prescription_items ?? []).map((row) => row.medication_name)

/** Runs the same thing with many different timings. The seed makes each one repeatable */
async function withManyTimings(run: () => Promise<void>) {
  for (let round = 1; round <= 60; round += 1) {
    let random = round
    startClean()
    database.delay = () => {
      random = (random * 48271) % 2147483647
      return random % 5
    }
    await run()
  }
}

function startClean() {
  resetDatabase()
  denied = []
  seed('patients',
    { id: ANA, clinic_id: 'a', first_name: 'Ana', last_name: 'Sol', email: 'ana@demo.test', phone: '555' },
    { id: LUIS, clinic_id: 'a', first_name: 'Luis' },
    { id: STRANGER, clinic_id: 'b', first_name: 'Otra' })
  seed('treatments',
    { id: uuid(21), clinic_id: 'a', patient_id: ANA },
    { id: uuid(22), clinic_id: 'a', patient_id: LUIS },
    { id: uuid(23), clinic_id: 'b', patient_id: STRANGER })
  seed('prescriptions', {
    id: RX, clinic_id: 'a', patient_id: ANA, treatment_id: uuid(21), prescription_number: '2026-00007', status: 'active',
    prescription_date: '2026-12-23', valid_until: '2027-01-22', prescriber_name: 'Dra. Uno', diagnosis: 'Dolor', notes: 'Nota',
  })
  seed('prescription_items',
    { id: 'i1', prescription_id: RX, sort_order: 0, created_at: '1', ...item('Viejo uno') },
    { id: 'i2', prescription_id: RX, sort_order: 0, created_at: '1', ...item('Viejo dos') })
}

beforeEach(startClean)
afterEach(() => {
  vi.useRealTimers()
})

describe('creating a prescription', () => {
  it('saves it with the next number and the medicines in the order they came', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T18:00:00Z') })
    const { status, data } = await answer(await create(prescription({
      diagnosis: ' Caries ', notes: '',
      items: [item('Uno', { sort_order: 2, duration: null }), item('Dos', { sort_order: 2 }), item('Tres')],
    })))
    expect(status).toBe(201)
    expect(data).toMatchObject({
      prescription_number: '2026-00008', status: 'active', diagnosis: 'Caries', notes: null, valid_until: null,
      patient: { first_name: 'Ana', email: 'ana@demo.test' },
    })
    expect(data.items.map((row: Row) => row.sort_order)).toEqual([0, 1, 2])
    expect(medicines(data.id)).toEqual(['Uno', 'Dos', 'Tres'])
  })

  it('takes the year of the clinic, not the one of the server', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T03:00:00Z') })
    expect((await answer(await create(prescription()))).data.prescription_number).toBe('2026-00008')
    vi.setSystemTime(new Date('2027-01-01T07:00:00Z'))
    expect((await answer(await create(prescription()))).data.prescription_number).toBe('2027-00001')
  })

  it('never gives the same number to prescriptions written at the same moment', async () => {
    await withManyTimings(async () => {
      const answers = await Promise.all([1, 2, 3].map(async () => (await answer(await create(prescription()))).data))
      const numbers = answers.map((row) => row.prescription_number)
      expect(new Set(numbers).size).toBe(3)
      for (const row of answers) {
        expect(saved(row.id).prescription_number).toBe(row.prescription_number)
        expect(medicines(row.id)).toEqual(['Ibuprofeno'])
      }
      expect(saved().prescription_number).toBe('2026-00007')
    })
  })

  it.each([
    ['prescriber_name', { prescriber_name: '  ' }],
    ['patient_id', { patient_id: '' }],
    ['prescription_date', { prescription_date: '2026-02-31' }],
    ['prescription_date', { prescription_date: '' }],
    ['valid_until', { valid_until: '22/01/2027' }],
    ['items.0.medication_name', { items: [item(' ')] }],
    ['items.1.dosage', { items: [item('Uno'), item('Dos', { dosage: ' ' })] }],
    ['items.0.frequency', { items: [item('Uno', { frequency: undefined })] }],
  ])('refuses a wrong %s and says so', async (field, wrong) => {
    expect(await answer(await create(prescription(wrong)))).toMatchObject({ status: 400, code: 'invalid_data', field })
    expect(database.tables.prescriptions).toHaveLength(1)
    expect(database.tables.prescription_items).toHaveLength(2)
  })

  it('refuses a day that is still to come, but not the one that is today further east', async () => {
    // 23:30 in Mexico City, 00:30 in Cancún
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T05:30:00Z') })
    expect(await answer(await create(prescription({ prescription_date: '2026-12-26' }))))
      .toMatchObject({ status: 400, code: 'invalid_data', field: 'prescription_date' })
    expect(database.tables.prescriptions).toHaveLength(1)
    expect((await create(prescription({ prescription_date: '2026-12-25' }))).status).toBe(201)
    vi.useRealTimers()
  })

  it('refuses a request without anything in it', async () => {
    const before = saved()
    // Reading the request already refuses what has no fields at all
    expect(await answer(await create(null))).toMatchObject({ status: 400, error: 'Invalid JSON payload' })
    expect(await answer(await create({}))).toMatchObject({ status: 400, code: 'invalid_data' })
    expect(saved()).toEqual(before)
  })

  it('refuses a prescription without medicines', async () => {
    expect(await answer(await create(prescription({ items: [] })))).toMatchObject({ status: 400, code: 'items_required' })
    expect(await answer(await create(prescription({ items: undefined })))).toMatchObject({ status: 400, code: 'items_required' })
  })

  it('refuses a validity that ends before the prescription starts', async () => {
    expect(await answer(await create(prescription({ valid_until: '2026-12-22' })))).toMatchObject({
      status: 400, code: 'valid_until_before_date',
    })
    expect((await create(prescription({ valid_until: '2026-12-23' }))).status).toBe(201)
  })

  it('refuses a patient or a treatment that is not of the clinic, or a treatment of another patient', async () => {
    expect(await answer(await create(prescription({ patient_id: STRANGER })))).toMatchObject({ status: 404, code: 'patient_not_found' })
    for (const treatment_id of [uuid(22), uuid(23), uuid(99)]) {
      expect(await answer(await create(prescription({ treatment_id })))).toMatchObject({ status: 404, code: 'treatment_not_found' })
    }
    expect((await answer(await create(prescription({ treatment_id: uuid(21) })))).data.treatment_id).toBe(uuid(21))
  })

  it.each(['prescriptions', 'prescription_items'])('leaves nothing behind when saving in %s breaks', async (broken) => {
    let writes = 0
    database.fails = (kind, table) => kind === 'save' && table === broken && (writes += 1) === (broken === 'prescriptions' ? 1 : 2)
    expect((await create(prescription({ items: [item('Uno'), item('Dos')] }))).status).toBe(500)
    expect(database.tables.prescriptions).toHaveLength(1)
    expect(database.tables.prescription_items).toHaveLength(2)
  })
})

describe('a form sent again after losing the connection', () => {
  const FORM = uuid(50)
  const resend = (extra: Row = {}) => create(prescription({ request_id: FORM, ...extra }))

  it('is one prescription, with what it says the last time', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T18:00:00Z') })
    const first = (await answer(await resend({ items: [item('Uno'), item('Dos')] }))).data
    const { status, data } = await answer(await resend({ diagnosis: 'Caries', items: [item('Uno', { dosage: '2 tabletas' })] }))
    expect(status).toBe(201)
    expect(data).toMatchObject({ id: first.id, prescription_number: '2026-00008', diagnosis: 'Caries', patient: { first_name: 'Ana' } })
    expect(data.items.map((row: Row) => [row.medication_name, row.dosage])).toEqual([['Uno', '2 tabletas']])
    expect(medicines(first.id)).toEqual(['Uno'])
    expect(database.tables.prescriptions).toHaveLength(2)
  })

  it('is one also while the first try is still being saved', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T18:00:00Z') })
    await withManyTimings(async () => {
      const [one, two] = await Promise.all([resend, resend].map(async (send) =>
        (await answer(await send({ items: [item('Uno'), item('Dos')] }))).data))
      expect(two.id).toBe(one.id)
      expect(medicines(one.id)).toEqual(['Uno', 'Dos'])
      expect(database.tables.prescriptions).toHaveLength(2)
      expect(saved(one.id).prescription_number).toBe('2026-00008')
    })
  })

  it('does not mix the medicines of a try that broke with the ones of now', async () => {
    let writes = 0
    // Nothing of what was saved could be taken back
    database.fails = (kind) => kind === 'delete' || (kind === 'save' && (writes += 1) === 3)
    expect((await resend({ items: [item('Uno'), item('Dos'), item('Tres')] })).status).toBe(500)
    database.fails = () => false

    const { id } = (await answer(await resend({ items: [item('Uno')] }))).data
    expect(medicines(id)).toEqual(['Uno'])
  })

  it('never leaves without medicines the one that was saved, when another try breaks', async () => {
    const statuses = new Set<string>()
    await withManyTimings(async () => {
      let writes = 0
      database.fails = (kind, table) => kind === 'save' && table === 'prescriptions' && (writes += 1) === 2
      const answers = await Promise.all([1, 2].map(async () =>
        answer(await resend({ items: [item('Uno'), item('Dos')] }))))
      statuses.add(answers.map(({ status }) => status).sort().join(' '))
      const id = answers.find(({ status }) => status === 201)?.data.id
      if (id) expect(medicines(id)).toEqual(['Uno', 'Dos'])
    })
    expect(statuses).toContain('201 500')
  })

  it('does not undo what somebody corrected after it was saved', async () => {
    const { id } = (await answer(await resend({ items: [item('Amoxicilina')] }))).data
    // The person may correct it in the same form as many times as it takes
    expect((await resend({ items: [item('Amoxicilina', { dosage: '2 tabletas' })] })).status).toBe(201)
    expect((await resend({ items: [item('Amoxicilina')] })).status).toBe(201)

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 })
    await update({ notes: 'Alérgica a la penicilina', items: [item('Clindamicina')] }, id)

    expect(await answer(await resend({ items: [item('Amoxicilina')] }))).toMatchObject({ status: 409, code: 'already_saved' })
    expect(saved(id).notes).toBe('Alérgica a la penicilina')
    expect(medicines(id)).toEqual(['Clindamicina'])
  })

  it('does not change one that was printed', async () => {
    const { id } = (await answer(await resend())).data
    saved(id).pdf_generated_at = '2026-12-23T20:00:00.000Z'
    expect(await answer(await resend({ diagnosis: 'Caries' }))).toMatchObject({ status: 409, code: 'already_saved' })
  })

  it('does not bring back one that was cancelled in the meantime', async () => {
    const { id } = (await answer(await resend())).data
    await cancel(id)
    expect(await answer(await resend({ diagnosis: 'Caries' }))).toMatchObject({ status: 409, code: 'prescription_closed' })
    expect(saved(id)).toMatchObject({ status: 'cancelled', diagnosis: null })
  })
})

describe('editing a prescription', () => {
  it('clears what comes empty and leaves alone what does not come', async () => {
    const { status, data } = await answer(await update({ diagnosis: '', notes: null, valid_until: '' }))
    expect(status).toBe(200)
    expect(data).toMatchObject({ diagnosis: null, notes: null, valid_until: null, prescriber_name: 'Dra. Uno', patient: { first_name: 'Ana' } })
    expect(medicines()).toEqual(['Viejo uno', 'Viejo dos'])
  })

  it('changes the medicines for the ones that come, in that order', async () => {
    const { data } = await answer(await update({ items: [item('Dos', { sort_order: 4 }), item('Uno', { sort_order: 1 })] }))
    expect(data.items.map((row: Row) => row.medication_name)).toEqual(['Dos', 'Uno'])
    expect(medicines()).toEqual(['Dos', 'Uno'])
  })

  it.each([['save', 'prescription_items'], ['patch', 'prescriptions']])(
    'keeps the prescription as it was when the %s in %s breaks', async (kind, table) => {
      let writes = 0
      database.fails = (write, where) => write === kind && where === table && (writes += 1) === (kind === 'save' ? 2 : 1)
      expect((await update({ diagnosis: 'Otro', items: [item('Uno'), item('Dos')] })).status).toBe(500)
      expect(medicines()).toEqual(['Viejo uno', 'Viejo dos'])
      expect(saved().diagnosis).toBe('Dolor')
    })

  it('keeps the new medicines when they were saved and only the answer got lost', async () => {
    let patches = 0
    database.fails = (write) => (write === 'patch' && (patches += 1) === 1 ? 'after' : false)
    const { status, data } = await answer(await update({ notes: 'Alergia a la penicilina', items: [item('Clindamicina')] }))

    expect({ status, notes: data.notes }).toEqual({ status: 200, notes: 'Alergia a la penicilina' })
    expect(medicines()).toEqual(['Clindamicina'])
    expect(database.tables.prescription_items.map((row) => row.medication_name)).toEqual(['Clindamicina'])
  })

  it('never shows the old medicines again, not even when they could not be removed', async () => {
    database.fails = (write) => write === 'delete'
    expect((await update({ items: [item('Uno')] })).status).toBe(200)
    const { data } = await answer(await GET(request('GET'), { params: Promise.resolve({ id: RX }) }))
    expect(data.items.map((row: Row) => row.medication_name)).toEqual(['Uno'])

    database.fails = () => false
    await update({ items: [item('Dos')] })
    expect(database.tables.prescription_items.map((row) => row.medication_name)).toEqual(['Dos'])
  })

  it('leaves one whole list when two people save it at the same moment', async () => {
    await withManyTimings(async () => {
      const answers = await Promise.all([
        update({ items: [item('A1'), item('A2'), item('A3')] }),
        update({ items: [item('B1'), item('B2')] }),
      ])
      expect(answers.map((response) => response.status)).toEqual([200, 200])
      expect(['A1 A2 A3', 'B1 B2']).toContain(medicines().join(' '))
    })
  })

  it('does not bring back the doses that somebody else corrected', async () => {
    const opened = [item('Amoxicilina'), item('Ibuprofeno')]
    await update({ items: opened })
    const corrected = [item('Amoxicilina', { dosage: '2 tabletas' }), item('Ibuprofeno')]
    await update({ items: corrected, seen: [{ items: opened }] })

    // On another screen, still with the list of before
    const stale = [item('Amoxicilina'), item('Ibuprofeno', { dosage: '3 tabletas' })]
    const { status, code, changed, data } = await answer(await update({ items: stale, notes: 'Otra', seen: [{ items: opened, notes: 'Nota' }] }))
    expect({ status, code }).toEqual({ status: 409, code: 'changed_meanwhile' })
    expect(Object.keys(changed)).toEqual(['items'])
    expect(changed.items.map((row: Row) => row.dosage)).toEqual(['2 tabletas', '1 tableta'])
    expect(data.items).toHaveLength(2)
    expect(saved().notes).toBe('Nota')

    expect((await update({ items: stale, seen: [{ items: changed.items }] })).status).toBe(200)
  })

  it('does not erase the notes or the diagnosis that somebody else wrote', async () => {
    await update({ notes: 'Alergia a la penicilina', diagnosis: 'Pulpitis', seen: [{ notes: 'Nota', diagnosis: 'Dolor' }] })

    const mine = { notes: 'Con comida', diagnosis: 'Gingivitis', prescriber_name: 'Dra. Dos' }
    expect(await answer(await update({ ...mine, seen: [{ notes: 'Nota', diagnosis: 'Dolor' }] }))).toMatchObject({
      status: 409, code: 'changed_meanwhile', changed: { notes: 'Alergia a la penicilina', diagnosis: 'Pulpitis' },
    })
    expect(saved()).toMatchObject({ notes: 'Alergia a la penicilina', diagnosis: 'Pulpitis', prescriber_name: 'Dra. Uno' })
  })

  it('does not leave in the prescription of one patient the dose of another', async () => {
    const seen = [{ patient_id: LUIS, items: [item('Viejo uno'), item('Viejo dos')] }]
    const items = [item('Viejo uno', { dosage: '500 mg' }), item('Viejo dos')]

    const { status, changed, data } = await answer(await update({ items, seen }))
    expect({ status, changed }).toEqual({ status: 409, changed: { patient_id: ANA } })
    expect(data.patient.first_name).toBe('Ana')
    expect((await answer(await update({ items, seen: [{ ...seen[0], patient_id: ANA }] }))).status).toBe(200)
  })

  it('compares also with the ones that were never corrected, as the form shows them', async () => {
    const seen = [{ items: ['Viejo uno', 'Viejo dos'].map((name) => item(name, { duration: '', medication_id: null })) }]
    expect((await update({ items: [item('Clindamicina')], seen })).status).toBe(200)
    expect(await answer(await update({ items: [item('Viejo uno')], seen }))).toMatchObject({ status: 409 })
    expect(medicines()).toEqual(['Clindamicina'])
  })

  it('takes the same list again when the answer of the first time got lost', async () => {
    const again = { items: [item('Amoxicilina', { duration: ' ' })], seen: [{ items: [item('Viejo uno'), item('Viejo dos')] }] }
    expect((await update(again)).status).toBe(200)
    expect((await update(again)).status).toBe(200)
    expect(medicines()).toEqual(['Amoxicilina'])
  })

  it('takes the medicines of one that had none, which the form shows as one to write', async () => {
    database.tables.prescription_items = []
    const seen = [{ items: [{ medication_id: null, medication_name: '', dosage: '', frequency: '' }] }]
    expect((await update({ items: [item('Amoxicilina')], seen })).status).toBe(200)
  })

  it('does not mind who wrote a note when only the medicines change', async () => {
    await update({ notes: 'Con comida' })
    const seen = [{ items: [item('Viejo uno'), item('Viejo dos')] }]
    expect((await update({ items: [item('Amoxicilina')], seen })).status).toBe(200)
    expect(saved().notes).toBe('Con comida')
  })

  it('does not let it lose the medicines or the name of who prescribes', async () => {
    expect(await answer(await update({ items: [] }))).toMatchObject({ status: 400, code: 'items_required' })
    expect(await answer(await update({ prescriber_name: ' ' }))).toMatchObject({ status: 400, code: 'invalid_data', field: 'prescriber_name' })
    expect(medicines()).toEqual(['Viejo uno', 'Viejo dos'])
  })

  it('checks the validity against the date it ends up with', async () => {
    expect(await answer(await update({ valid_until: '2026-12-01' }))).toMatchObject({ code: 'valid_until_before_date' })
    expect((await update({ prescription_date: '2026-11-01', valid_until: '2026-11-30' })).status).toBe(200)
    expect(await answer(await update({ prescription_date: '2026-12-01' }))).toMatchObject({ code: 'valid_until_before_date' })
    expect((await update({ prescription_date: '2026-12-01', valid_until: '' })).status).toBe(200)
  })

  it('does not take it to a day that is still to come, and corrects an old one that is there', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
    expect(await answer(await update({ prescription_date: '2027-01-10' })))
      .toMatchObject({ status: 400, code: 'invalid_data', field: 'prescription_date' })
    expect(saved().prescription_date).toBe('2026-12-23')

    saved().prescription_date = '2027-01-10'
    expect((await update({ notes: 'Otra' })).status).toBe(200)
    expect(saved()).toMatchObject({ prescription_date: '2027-01-10', notes: 'Otra' })
    vi.useRealTimers()
  })

  it('edits a note of an old prescription whose dates were already wrong', async () => {
    saved().valid_until = '2020-01-01'
    expect((await update({ notes: 'Otra' })).status).toBe(200)
  })

  it('moves it to another patient of the clinic without the treatment of the first one', async () => {
    expect(await answer(await update({ patient_id: STRANGER }))).toMatchObject({ status: 404, code: 'patient_not_found' })
    expect((await answer(await update({ patient_id: LUIS }))).data).toMatchObject({ patient_id: LUIS, treatment_id: null })
    expect(await answer(await update({ treatment_id: uuid(21) }))).toMatchObject({ status: 404, code: 'treatment_not_found' })
    expect((await answer(await update({ treatment_id: uuid(22) }))).data.treatment_id).toBe(uuid(22))
  })

  it('does not touch a cancelled prescription', async () => {
    saved().status = 'cancelled'
    for (const change of [{ status: 'active' }, { notes: 'Otra' }, { items: [item('Uno')] }]) {
      expect(await answer(await update(change))).toMatchObject({ status: 409, code: 'prescription_closed' })
    }
    expect(saved()).toMatchObject({ status: 'cancelled', notes: 'Nota' })
    expect(medicines()).toEqual(['Viejo uno', 'Viejo dos'])
  })

  it('asks for the same permission to cancel here as to cancel with DELETE', async () => {
    denied = ['prescriptions.delete']
    expect((await update({ status: 'cancelled' })).status).toBe(403)
    expect(saved().status).toBe('active')
    expect((await update({ status: 'dispensed' })).status).toBe(200)
  })

  it('takes another correction after one whose answer got lost, whichever of the two is saved', async () => {
    const before = [item('Viejo uno'), item('Viejo dos')]
    const wrong = [item('Viejo uno', { dosage: '8 mg' }), item('Viejo dos')]
    const seen = [{ items: before }, { items: wrong }]
    await update({ items: wrong, seen: [{ items: before }] })

    expect((await update({ items: before, seen })).status).toBe(200)
    expect((await update({ items: [item('Clindamicina')], seen })).status).toBe(200)
    expect(await answer(await update({ items: before, seen }))).toMatchObject({ status: 409, code: 'changed_meanwhile' })
  })
})

describe('cancelling a prescription', () => {
  it('cancels it once and keeps it for the record', async () => {
    saved().status = 'dispensed'
    expect((await cancel()).status).toBe(200)
    expect(saved()).toMatchObject({ status: 'cancelled', prescription_number: '2026-00007' })
    expect((await cancel()).status).toBe(200)
  })
})

it('refuses a medicine that another clinic added, not the ones that come with the app', async () => {
  seed('medications',
    { id: uuid(31), clinic_id: 'b', name: 'Ajeno' },
    { id: uuid(32), clinic_id: null, name: 'De la app' },
    { id: uuid(33), clinic_id: 'a', name: 'Propio' })
  const withMedicine = (last: number) => ({ items: [item('Ibuprofeno', { medication_id: uuid(last) })] })

  expect(await answer(await create(prescription(withMedicine(31))))).toMatchObject({ status: 400, code: 'invalid_data' })
  expect((await update(withMedicine(31))).status).toBe(400)
  expect(database.tables.prescriptions).toHaveLength(1)
  expect(medicines()).toEqual(['Viejo uno', 'Viejo dos'])

  // The last one was deleted from the catalogue, and it stops nobody
  for (const last of [32, 33, 34]) expect((await create(prescription(withMedicine(last)))).status).toBe(201)
})

describe('a prescription of another clinic', () => {
  it('cannot be edited nor cancelled, and neither can one that does not exist', async () => {
    saved().clinic_id = 'b'
    for (const id of [RX, uuid(99)]) {
      expect(await answer(await update({ notes: 'Otra' }, id))).toMatchObject({ status: 404, code: 'prescription_not_found' })
      expect(await answer(await cancel(id))).toMatchObject({ status: 404, code: 'prescription_not_found' })
    }
    expect(saved()).toMatchObject({ status: 'active', notes: 'Nota' })
  })
})
