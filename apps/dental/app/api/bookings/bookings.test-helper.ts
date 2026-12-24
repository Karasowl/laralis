import { NextRequest } from 'next/server'
import { vi } from 'vitest'
import { answerRequest } from '@/convex/bookingAvailability'
import { runHandler } from '@/convex/lib/fakeDb.test-helper'

export type Row = Record<string, any>

export const CLINIC = '11111111-1111-4111-8111-111111111111'
export const BOOKING = '22222222-2222-4222-8222-222222222222'

const freshFake = () => ({
  tables: {
    patients: [
      { id: 'ana', clinic_id: CLINIC, first_name: 'Ana', last_name: 'López Ríos', email: 'ana@example.com', phone: '722 123 4567' },
    ],
    services: [{ id: 'cleaning', clinic_id: CLINIC, name: 'Limpieza', est_minutes: 30, price_cents: 90000 }],
    public_bookings: [{
      id: BOOKING, clinic_id: CLINIC, service_id: 'cleaning', patient_id: null, patient_name: 'Eva Sol', patient_email: null,
      patient_phone: '5550001111', requested_date: '2026-06-22', requested_time: '10:00', status: 'pending',
    }],
    treatments: [],
  } as Record<string, Row[]>,
  permissions: ['treatments.view', 'treatments.create', 'patients.view'],
  askedPermissions: [] as string[],
  lostConnection: null as 'before' | 'after' | null,
  /** Runs right before the answer is saved, like somebody else who was faster */
  beforeSaving: (() => {}) as () => unknown,
})

/** A clinic with one patient and one request. Each test changes only what it is about */
export let fake = freshFake()
let clock = 0
let lastMutation: Promise<unknown> = Promise.resolve()

export const rowsOf = (table: string) => (fake.tables[table] ??= [])
export const findRow = (table: string, id: string) => rowsOf(table).find((row) => row.id === id)
export const remove = (table: string, id: string) => { fake.tables[table] = rowsOf(table).filter((row) => row.id !== id) }
/** Puts them in the clinic, as if they had just been saved */
export const add = (table: string, ...rows: Row[]) => {
  rowsOf(table).push(...rows.map((row) => ({ clinic_id: CLINIC, _creationTime: ++clock, ...row })))
}
export const askedBy = (contact: Row) => Object.assign(rowsOf('public_bookings')[0], contact)
/** Another request like the first one, with its own answers */
export const askedAlso = (id: string, contact: Row) => add('public_bookings', { ...rowsOf('public_bookings')[0], id, ...contact })

const db = {
  query: (table: string) => ({
    withIndex: (_index: string, range: (q: Row) => unknown) => ({
      first: async () => {
        let id = ''
        range({ eq: (_field: string, value: string) => { id = value } })
        const row = findRow(table, id)
        if (row) row._id ??= `${table}/${id}`
        return row ?? null
      },
    }),
  }),
  insert: async (table: string, row: Row) => add(table, { ...row, _id: `${table}:${row.id}` }),
  patch: async (_id: string, changes: Row) => {
    Object.assign(Object.values(fake.tables).flat().find((row) => row._id === _id) ?? {}, changes)
  },
}

const userHasPermission = async (_userId: string, _clinicId: string, permission: string) => fake.permissions.includes(permission)

/** What the routes get instead of the real modules, for the vi.mock of each test file */
export const modules = {
  headers: { cookies: () => ({ get: () => undefined }) },
  clinic: { resolveClinicContext: async () => ({ clinicId: CLINIC, userId: 'u' }) },
  permissions: {
    userHasPermission,
    forbiddenIfMissingPermission: async (userId: string, clinicId: string, permission: string) => {
      fake.askedPermissions.push(permission)
      return (await userHasPermission(userId, clinicId, permission)) ? null : Response.json({ error: 'Forbidden' }, { status: 403 })
    },
  },
  backend: { shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true },
  convexServer: {
    listConvexDocumentsByClinic: async (table: string, clinicId: string) => rowsOf(table).filter((row) => row.clinic_id === clinicId),
    listConvexTable: async (table: string) => rowsOf(table),
    getConvexDocumentByLegacyId: async (table: string, id: string) => {
      const row = findRow(table, id)
      return row ? { ...row } : null
    },
  },
  // The function that Convex runs, on the tables of the test
  convexClient: {
    getConvexBridgeSecret: () => 'secret',
    getConvexHttpClient: () => ({
      mutation: async (_reference: unknown, args: Row) => {
        const during = fake.beforeSaving
        fake.beforeSaving = () => {}
        await during()
        if (fake.lostConnection === 'before') throw new Error('connection lost')
        // Convex runs them one after the other
        const answer = lastMutation.then(() => runHandler(answerRequest, { db }, args))
        lastMutation = answer.catch(() => {})
        await answer
        if (fake.lostConnection === 'after') throw new Error('connection lost')
        return answer
      },
    }),
  },
  rowBatch: {
    applyRowOperations: async (operations: Row[]) => {
      for (const { op, table, id, changes } of operations) {
        if (op === 'delete') remove(table, id)
        else Object.assign(findRow(table, id) ?? {}, changes)
      }
    },
  },
}

export function startFake() {
  fake = freshFake()
  vi.useFakeTimers({ toFake: ['Date'] })
  // 12:00 in Mexico
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'secret')
}

export function stopFake() {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
}

/** `choice` is the record that a person chose. Null in it is a new one */
export async function answer(action: 'confirm' | 'reject', id = BOOKING, choice: { patient_id?: string | null } = {}) {
  const { PATCH } = await import('./[id]/route')
  const response = await PATCH(
    new NextRequest(`http://localhost/api/bookings/${id}`, { method: 'PATCH', body: JSON.stringify({ action, ...choice }) }),
    { params: { id } }
  )
  return { status: response.status, ...(await response.json()) } as Row
}

export const confirm = (id?: string) => answer('confirm', id)
export const confirmFor = (patient_id: string | null, id?: string) => answer('confirm', id, { patient_id })

export async function check(id = BOOKING) {
  const { GET } = await import('./[id]/route')
  const response = await GET(new NextRequest(`http://localhost/api/bookings/${id}`), { params: { id } })
  return { status: response.status, ...(await response.json()) } as Row
}

export async function getPending(): Promise<Row[]> {
  const { GET } = await import('./route')
  return (await (await GET(new NextRequest('http://localhost/api/bookings?status=pending'))).json()).data
}
