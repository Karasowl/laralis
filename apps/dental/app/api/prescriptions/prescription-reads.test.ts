// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { readPages } from '@/lib/pdf/read-pages'
import { database, findRow, resetDatabase, seed } from './memory-database'
import type { Row } from './prescription-rules'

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

// Drawing a file takes its time when the computer is busy
vi.setConfig({ testTimeout: 30_000 })

import { GET as getList } from './route'
import { GET as getDetail } from './[id]/route'
import { GET as getPdf } from './[id]/pdf/route'

const request = (query = '') => new NextRequest(`http://localhost/api/prescriptions?${query}`)
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const list = async (query = ''): Promise<Row[]> => (await (await getList(request(query))).json()).data
const detail = (id: string) => getDetail(request(), params(id))
const download = (id: string) => getPdf(request(), params(id))
const ids = (rows: Row[]) => rows.map((row) => row.id)

beforeEach(() => {
  resetDatabase()
  denied = []
  seed('clinics',
    { id: 'a', name: 'Clínica Ñandú', address: 'Av. Uno 23, Toluca', phone: '722 000 0000' },
    { id: 'b', name: 'Otra' })
  seed('patients',
    { id: 'ana', clinic_id: 'a', first_name: 'Ana', last_name: 'Sol', phone: '555', birth_date: '1990-05-01', address: 'Calle 1', notes: 'Privado' },
    { id: 'luis', clinic_id: 'a', first_name: 'Luis' },
    { id: 'eva', clinic_id: 'b', first_name: 'Eva' })
  seed('services', { id: 'cleaning', clinic_id: 'a', name: 'Limpieza' })
  seed('treatments',
    { id: 'visit', clinic_id: 'a', patient_id: 'ana', service_id: 'cleaning', treatment_date: '2026-12-20' },
    { id: 'other-visit', clinic_id: 'b', patient_id: 'eva', treatment_date: '2026-12-20' })
  seed('medications',
    { id: 'shared', clinic_id: null, name: 'Ibuprofeno' },
    { id: 'own', clinic_id: 'a', name: 'Enjuague' },
    { id: 'foreign', clinic_id: 'b', name: 'De otra clínica' })
  const base = { clinic_id: 'a', status: 'active', prescriber_name: 'Dra. Uno' }
  seed('prescriptions',
    { ...base, id: 'old', patient_id: 'ana', treatment_id: 'visit', prescription_number: '2026-00001', prescription_date: '2026-12-20', created_at: '2026-12-20T10:00:00Z' },
    { ...base, id: 'morning', patient_id: 'luis', prescription_number: '2026-00002', prescription_date: '2026-12-23', created_at: '2026-12-23T10:00:00Z' },
    { ...base, id: 'noon', patient_id: 'ana', prescription_number: '2026-00003', prescription_date: '2026-12-23', created_at: '2026-12-23T12:00:00Z', status: 'cancelled' },
    // Saved when nobody checked whose patient and treatment they were
    { ...base, id: 'mixed', patient_id: 'eva', treatment_id: 'other-visit', prescription_number: '2026-00004', prescription_date: '2026-12-01' },
    { ...base, id: 'theirs', clinic_id: 'b', patient_id: 'eva', prescription_number: '2026-00001', prescription_date: '2026-12-23' })
  const item = { dosage: '1 tableta', frequency: 'Cada 8 horas' }
  seed('prescription_items',
    { ...item, id: 'i3', prescription_id: 'old', medication_name: 'Tres', sort_order: 2, medication_id: 'foreign' },
    { ...item, id: 'i1', prescription_id: 'old', medication_name: 'Uno', sort_order: 0, medication_id: 'shared' },
    { ...item, id: 'i2', prescription_id: 'old', medication_name: 'Dos', sort_order: 1, medication_id: 'own' },
    { ...item, id: 'i4', prescription_id: 'theirs', medication_name: 'Ajeno', sort_order: 0 })
})

describe('the list of prescriptions', () => {
  it('has the ones of the clinic, the last one written first', async () => {
    const rows = await list()
    expect(ids(rows)).toEqual(['noon', 'morning', 'old', 'mixed'])
    expect(rows[2].patient).toEqual({ id: 'ana', first_name: 'Ana', last_name: 'Sol', email: null, phone: '555' })
    expect(rows[2].items.map((row: Row) => row.medication_name)).toEqual(['Uno', 'Dos', 'Tres'])
    expect(rows[1].items).toEqual([])
    expect(rows[3].patient).toBeNull()
  })

  it('narrows down by patient, treatment, status and dates', async () => {
    expect(ids(await list('patientId=ana'))).toEqual(['noon', 'old'])
    expect(ids(await list('treatmentId=visit'))).toEqual(['old'])
    expect(ids(await list('status=cancelled'))).toEqual(['noon'])
    expect(ids(await list('startDate=2026-12-20&endDate=2026-12-22'))).toEqual(['old'])
    expect(ids(await list('patientId=ana&status=active&startDate=2026-12-21'))).toEqual([])
  })

  it('finds as expired the ones past their last day, and leaves them as they were saved', async () => {
    const past = { clinic_id: 'a', status: 'active', prescriber_name: 'Dra. Uno', patient_id: 'ana', prescription_date: '2025-02-01' }
    seed('prescriptions',
      { ...past, id: 'past', prescription_number: '2025-00001', valid_until: '2025-02-08' },
      { ...past, id: 'still-valid', prescription_number: '2025-00002', valid_until: '2999-02-08' })

    expect(ids(await list('status=expired'))).toEqual(['past'])
    expect(ids(await list('status=active'))).toEqual(['morning', 'old', 'mixed', 'still-valid'])
    expect(findRow('prescriptions', 'past')?.status).toBe('active')
  })
})

describe('one prescription', () => {
  it('comes with its patient, its treatment and the medicines of the catalogue', async () => {
    const { data } = await (await detail('old')).json()
    expect(data.patient).toMatchObject({ first_name: 'Ana', birth_date: '1990-05-01', address: 'Calle 1' })
    expect(data.patient).not.toHaveProperty('notes')
    expect(data.treatment).toEqual({
      id: 'visit', treatment_date: '2026-12-20', service: { id: 'cleaning', name: 'Limpieza' },
    })
    expect(data.items.map((row: Row) => row.medication?.name)).toEqual(['Ibuprofeno', 'Enjuague', undefined])
  })

  it('shows nothing of another clinic', async () => {
    for (const id of ['theirs', 'nobody']) {
      const response = await detail(id)
      expect(response.status).toBe(404)
      expect((await response.json()).code).toBe('prescription_not_found')
    }
    expect((await (await detail('mixed')).json()).data).toMatchObject({ id: 'mixed', patient: null, treatment: null })
  })

  it('never lets out what Convex adds to the rows', async () => {
    const text = JSON.stringify([await list(), await (await detail('old')).json()])
    expect(text).not.toMatch(/_id"?:"?(prescriptions|medications)\d|_creationTime|legacy|convex_/)
  })
})

describe('the PDF', () => {
  it('downloads with its name and leaves a note of when', async () => {
    const response = await download('old')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
    expect(response.headers.get('Content-Disposition')).toBe(
      `attachment; filename="receta-2026-00001.pdf"; filename*=UTF-8''receta-2026-00001.pdf`
    )
    const file = Buffer.from(await response.arrayBuffer())
    expect(file.subarray(0, 4).toString()).toBe('%PDF')
    expect(readPages(file)[0]).toContain('Clínica ÑandúAv. Uno 23, Toluca  |  Tel: 722 000 0000RECETA MÉDICA')
    expect(readPages(file)[0]).toMatch(/Ana Sol.*1\. Uno.*2\. Dos.*3\. Tres.*Dra\. Uno/)
    expect(response.headers.get('Content-Length')).toBe(String(file.length))
    expect(Date.parse(findRow('prescriptions', 'old')?.pdf_generated_at)).toBeGreaterThan(0)
  })

  it('downloads the same when that note cannot be saved', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    database.fails = (kind) => kind === 'patch'
    expect((await download('old')).status).toBe(200)
    expect(consoleError).toHaveBeenCalledOnce()
    consoleError.mockRestore()
  })

  it('is also there for a cancelled prescription, but not for the one of another clinic', async () => {
    expect((await download('noon')).status).toBe(200)
    expect((await download('theirs')).status).toBe(404)
    expect(findRow('prescriptions', 'theirs')).not.toHaveProperty('pdf_generated_at')
  })
})

it('asks for the permission to see or to print', async () => {
  denied = ['prescriptions.view']
  expect((await getList(request())).status).toBe(403)
  expect((await detail('old')).status).toBe(403)
  denied = ['prescriptions.print']
  expect((await download('old')).status).toBe(403)
})
