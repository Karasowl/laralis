// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const SCREEN = '11111111-1111-4111-8111-111111111111'
const THEIRS = '22222222-2222-4222-8222-222222222222'
type Row = Record<string, any>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, writes: 0, clinics: [] as string[] }))
const table = (name: string) => (db.tables[name] ??= [])
const jar = new Map<string, string>()

vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => { jar.set(name, value) },
    delete: (name: string) => { jar.delete(name) },
  }),
}))
vi.mock('next-intl/server', () => ({ getLocale: async () => 'es', getTranslations: async () => (key: string) => key }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {}, isUsingServiceRole: true }))
vi.mock('@/lib/supabase', () => ({ isSupabaseConfigured: () => false }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user' } }, error: null }) } }),
}))
// lib/clinic is the real one. It reads the clinics of the person from getConvexAuthContext or, when it
// is the version that reads their whole access at once, from request-access
vi.mock('@/lib/auth/request-access', () => {
  const access = async () => ({
    userId: 'user',
    userMetadata: {},
    workspaces: [{ id: 'w', owner_id: 'user' }],
    workspaceUsers: [{ workspace_id: 'w', role: 'owner', is_active: true }],
    workspaceMembers: [],
    clinicUsers: [],
    clinics: db.clinics.map((id) => ({ id, workspace_id: 'w' })),
    roleGrants: [],
    customRoles: [],
  })
  return { getUserAccess: access, getSignedInAccess: access, isInvalidSessionError: () => false }
})
vi.mock('@/lib/auth/convex-session', () => ({
  getAuthBackend: () => 'convex',
  isConvexAuthEnabled: () => true,
  getConvexSessionFromCookieStore: async () => ({ sub: 'user', email: '', iat: 0, exp: 0 }),
}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  getConvexAuthContext: async () => ({ clinics: db.clinics.map((id) => ({ id })), defaultClinic: { id: db.clinics[0] } }),
  convexUserHasPermission: async () => true,
  getConvexAuthUserLegacyId: async () => null,
  listConvexDocumentsByClinic: async (name: string, clinicId: string) => table(name).filter((row) => row.clinic_id === clinicId),
  listConvexTable: async (name: string) => table(name),
  getConvexDocumentByLegacyId: async (name: string, id: string) => table(name).find((row) => row.id === id) ?? null,
  upsertConvexDocumentByLegacyId: async (name: string, _id: string, row: Row) => { db.writes += 1; table(name).push(row) },
  patchConvexDocumentByLegacyId: async () => { db.writes += 1 },
  deleteConvexDocumentByLegacyId: async () => { db.writes += 1 },
}))

import { POST as createAsset } from './route'
import { POST as createCategory } from '../categories/route'
import { DELETE as deleteCategory, PUT as renameCategory } from '../categories/[id]/route'
import { POST as createExpense } from '../expenses/route'
import { POST as createFixedCost } from '../fixed-costs/route'
import { POST as createService } from '../services/route'
import { POST as saveTime } from '../settings/time/route'
import { POST as createSupply } from '../supplies/route'

const send = (handler: any, method: string, path: string, body?: Row) =>
  handler(new NextRequest(`http://localhost/api${path}`, { method, body: body && JSON.stringify(body) }), { params: { id: 'shared' } })

const WRITES: [string, (clinicId: string) => Promise<Response>][] = [
  ['an asset', (clinic_id) => send(createAsset, 'POST', '/assets', { clinic_id, name: 'Sillón', purchase_price_pesos: 60000, depreciation_months: 60 })],
  ['a fixed cost', (clinic_id) => send(createFixedCost, 'POST', '/fixed-costs', { clinic_id, category: 'rent', concept: 'Renta', amount_cents: 1850000 })],
  ['the work time', (clinic_id) => send(saveTime, 'POST', '/settings/time', { clinic_id, work_days: 20, hours_per_day: 8, real_pct: 80 })],
  ['a supply', (clinic_id) => send(createSupply, 'POST', '/supplies', { clinic_id, name: 'Guantes', category: 'insumo', presentation: 'caja', price_cents: 18990, portions: 100, stock_quantity: 0 })],
  ['a service', (clinic_id) => send(createService, 'POST', '/services', { clinic_id, name: 'Limpieza', category: 'otros', est_minutes: 45, margin_pct: 60, target_price: 650 })],
  ['an expense', (id) => send(createExpense, 'POST', `/expenses?clinicId=${id}`, { expense_date: '2026-12-10', category: 'Otros', amount_cents: 10000 })],
  ['an expense that Lara wrote', (clinic_id) => send(createExpense, 'POST', '/expenses', { clinic_id, expense_date: '2026-12-10', category: 'Otros', amount_cents: 10000 })],
  ['a category', (id) => send(createCategory, 'POST', `/categories?type=supplies&clinicId=${id}`, { name: 'Radiografías' })],
  ['the name of a shared category', (id) => send(renameCategory, 'PUT', `/categories/shared?type=supplies&clinicId=${id}`, { name: 'Barreras' })],
  ['the removal of a category', (id) => send(deleteCategory, 'DELETE', `/categories/shared?type=supplies&clinicId=${id}`)],
]

beforeEach(() => {
  jar.clear()
  jar.set('clinicId', SCREEN)
  Object.assign(db, { writes: 0, clinics: [THEIRS], tables: {
    supplies: [{ id: 'gloves', clinic_id: THEIRS, category: 'proteccion' }],
    clinics: [{ id: SCREEN, workspace_id: 'w' }, { id: THEIRS, workspace_id: 'w' }],
    categories: [
      { id: 'shared', entity_type: 'supply', name: 'proteccion', display_name: 'Protección', is_system: true, is_active: true },
      { id: 'other', entity_type: 'expense', name: 'otros', display_name: 'Otros', is_system: true, is_active: true },
    ],
  } })
})

describe('the person lost access to the clinic of the screen while it was open', () => {
  it.each(WRITES)('does not store %s in another of their clinics', async (_name, write) => {
    expect((await write(SCREEN)).status).toBe(403)
    expect(db.writes).toBe(0)
  })

  it.each(WRITES)('stores %s while they have access', async (_name, write) => {
    expect((await write(THEIRS)).ok).toBe(true)
    expect(db.writes).toBeGreaterThan(0)
  })
})

it('stores what Lara wrote in the clinic of its screen when another tab changed the current one', async () => {
  db.clinics = [THEIRS, SCREEN]
  jar.set('clinicId', THEIRS)
  const [, write] = WRITES.find(([name]) => name === 'an expense that Lara wrote')!
  expect((await write(SCREEN)).ok).toBe(true)
  expect(table('expenses').map(({ clinic_id }) => clinic_id)).toEqual([SCREEN])
})
