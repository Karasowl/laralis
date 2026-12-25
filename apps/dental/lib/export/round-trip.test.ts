import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Clinics where the person cannot export, although they can enter. */
const cannotExport = vi.hoisted(() => new Set<string>())

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/permissions', () => ({
  userHasPermission: async (userId: string, clinicId: string) =>
    !cannotExport.has(clinicId) && fakeConvexServer.convexUserHasClinicAccess(userId, clinicId),
}))

import { fakeConvex, fakeConvexServer } from '@/tests/helpers/fake-convex'
import { bundleKey, checksumOf, findProblem, type ExportBundle } from './bundle'
import { exportWorkspace } from './exporter'
import { importWorkspace } from './importer'

const owner = { userId: 'owner', userEmail: 'owner@laralis.test' }
const uuid = (digit: number) => `${String(digit).repeat(8)}-0000-4000-8000-000000000000`
const DELETED_SERVICE = uuid(7)

const treatment = {
  id: 't1',
  clinic_id: 'a',
  patient_id: 'p1',
  service_id: 's1',
  created_by: uuid(9),
  price_cents: 98700,
  amount_paid_cents: 12300,
  payments: [{ amount_cents: 12300, method: 'cash' }],
  snapshot_costs: { fixed_cost_per_minute_cents: 0.5, 'weird.key': null },
}

function seed() {
  fakeConvex.seed('workspaces', [{ id: 'ws', name: 'Sonrisa', slug: 'sonrisa', owner_id: 'owner', created_at: '2026-01-01', status: 'active' }])
  fakeConvex.seed('clinics', [
    {
      id: 'a',
      workspace_id: 'ws',
      name: 'Centro',
      slug: 'centro',
      price_rounding: 50,
      booking_config: { enabled: true, services: ['s1'] },
      notification_settings: { email_enabled: true, reminder_enabled: true, sms: { enabled: true, twilio_auth_token: 'KEY', staff: { enabled: true } } },
    },
    { id: 'b', workspace_id: 'ws', name: 'Norte' },
    { id: 'z', workspace_id: 'other', name: 'Ajena' },
  ])
  fakeConvex.seed('workspace_users', [
    { id: 'w1', workspace_id: 'ws', user_id: 'owner', role: 'owner', is_active: true, allowed_clinics: ['a', 'b'] },
    { id: 'w2', workspace_id: 'ws', user_id: 'admin', role: 'admin', is_active: true, allowed_clinics: ['b'] },
  ])
  fakeConvex.seed('custom_role_templates', [{ id: 'k1', workspace_id: 'ws', name: 'Caja', permissions: { 'expenses.view': true } }])
  fakeConvex.seed('categories', [{ id: 'meta', clinic_id: null, name: 'Meta Ads' }, { id: 'own', clinic_id: 'a', name: 'Radio' }])
  fakeConvex.seed('settings_time', [{ id: 'st', clinic_id: 'a', work_days: 20, real_hours_percentage: 75 }])
  fakeConvex.seed('assets', [{ id: 'as', clinic_id: 'a', purchase_price_cents: 100000, depreciation_months: 36 }])
  fakeConvex.seed('supplies', [{ id: 'su', clinic_id: 'a', name: 'Guantes', price_cents: 1050 }])
  fakeConvex.seed('services', [{ id: 's1', clinic_id: 'a', price_cents: 100000, discount_type: 'percentage', discount_value: 5 }])
  fakeConvex.seed('service_supplies', [{ id: 'ss', service_id: 's1', supply_id: 'su', qty: 2 }])
  fakeConvex.seed('marketing_campaigns', [
    { id: 'c1', clinic_id: 'a', platform_id: 'meta', name: 'Mayo' },
    { id: 'c2', clinic_id: 'a', platform_id: 'meta', name: 'Volantes' },
  ])
  fakeConvex.seed('expenses', [
    {
      id: 'e1', clinic_id: 'a', category: 'Marketing', amount_cents: 140000, campaign_id: null,
      campaign_shares: [{ campaign_id: 'c1', amount_cents: 90000 }, { campaign_id: 'c2', amount_cents: 30000 }],
    },
  ])
  fakeConvex.seed('patients', [
    { id: 'p1', clinic_id: 'a', first_name: 'Íñigo', campaign_id: 'c1', referred_by_patient_id: 'p2', custom: { related: ['p2'] } },
    { id: 'p2', clinic_id: 'a', first_name: 'Ana' },
    { id: 'p3', clinic_id: 'b', first_name: 'Beto' },
  ])
  fakeConvex.seed('treatments', [treatment, { ...treatment, id: 't2', service_id: DELETED_SERVICE }])
  fakeConvex.seed('scheduled_reminders', [
    { id: 'r1', clinic_id: 'a', treatment_id: 't1', status: 'pending', scheduled_for: '2020-01-01T00:00:00Z' },
    { id: 'r2', clinic_id: 'a', treatment_id: 't1', status: 'pending', scheduled_for: '2999-01-01T00:00:00Z' },
  ])
  fakeConvex.seed('invitations', [{ id: 'i1', clinic_id: 'a', email: 'x@laralis.test', token: 'INVITE' }])
  fakeConvex.seed('push_subscriptions', [{ id: 'u1', clinic_id: 'a', endpoint: 'https://push' }])
  fakeConvex.seed('clinic_google_calendar', [{ id: 'g1', clinic_id: 'a', access_token: 'GOOGLE' }])
}

const clinicCalled = (bundle: ExportBundle, name: string) => bundle.data.clinics.find(({ clinic }) => clinic.name === name)!

/** The content of a clinic without what an import changes on purpose: ids, access and dates of the copy. */
function comparable(bundle: ExportBundle, name: string) {
  const { clinic, ...rest } = clinicCalled(bundle, name)
  const tables: Record<string, unknown> = Object.fromEntries(
    Object.entries(rest).filter(([key]) => !['clinicUsers', 'invitations', 'recordCounts'].includes(key))
  )
  const labels = new Map<string, string>()
  Object.entries({ clinic: [clinic], ...tables }).forEach(([table, rows]) =>
    (rows as Array<{ id: string }>).forEach((row, index) => labels.set(row.id, `${table} ${index}`))
  )
  labels.set(bundle.data.workspace.id, 'the workspace')
  const text = Array.from(labels).reduce((all, [id, label]) => all.replaceAll(`"${id}"`, `"${label}"`), JSON.stringify({ clinic, tables }))
  return JSON.parse(text)
}

describe('exporting a workspace and importing it', () => {
  beforeEach(() => {
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'test')
    fakeConvex.reset()
    seed()
  })

  it('brings back every row with all its columns and touches nothing that was there', async () => {
    const before = fakeConvex.dump()
    const original = await exportWorkspace('ws', owner)
    expect(findProblem(JSON.parse(JSON.stringify(original)))).toBeNull()
    const { workspaceId, clinicIds, recordsImported } = await importWorkspace(original, 'owner')
    expect(clinicIds).toHaveLength(2)
    expect(recordsImported).toMatchObject({ clinics: 2, patients: 3, treatments: 2, service_supplies: 1 })

    const copy = await exportWorkspace(workspaceId, owner)
    const [was, is] = [comparable(original, 'Centro'), comparable(copy, 'Centro')]
    // The deleted service has another id in the copy, so it cannot point to a row of someone else.
    expect(JSON.stringify(copy)).not.toContain(DELETED_SERVICE)
    expect(is.tables.treatments[1].service_id).toMatch(/-/)
    is.tables.treatments[1].service_id = DELETED_SERVICE
    // Its patients must not receive every message twice, nor its bookings land in two places.
    expect(is.clinic.notification_settings).toEqual({ email_enabled: false, reminder_enabled: true, sms: { enabled: false, staff: { enabled: false } } })
    expect(is.clinic).toMatchObject({ slug: null, booking_config: { enabled: false } })
    expect(is.tables.scheduledReminders.map((row: { status: string }) => row.status)).toEqual(['cancelled', 'pending'])
    for (const side of [was, is]) {
      side.tables.scheduledReminders = null
      delete side.clinic.notification_settings
      delete side.clinic.slug
      delete side.clinic.booking_config.enabled
    }
    expect(is).toEqual(was)
    expect(comparable(copy, 'Norte')).toEqual(comparable(original, 'Norte'))
    expect(copy.data.customRoleTemplates).toMatchObject([{ name: 'Caja', permissions: { 'expenses.view': true } }])

    const after = fakeConvex.dump()
    for (const [table, rows] of Object.entries(before)) expect(after[table]).toEqual(expect.arrayContaining(rows))
    expect(after.categories.filter((row) => !row.clinic_id)).toHaveLength(1)
  })

  it('shares the expense of the copy among the campaigns of the copy', async () => {
    const { clinicIds } = await importWorkspace(await exportWorkspace('ws', owner), 'owner')
    const inCopy = (table: string) => fakeConvex.rows(table).filter((row) => clinicIds.includes(String(row.clinic_id)))
    const idOf = (name: string) => inCopy('marketing_campaigns').find((row) => row.name === name)?.id
    expect(['c1', 'c2']).not.toContain(idOf('Mayo'))
    expect(inCopy('expenses')).toMatchObject([
      { amount_cents: 140000, campaign_id: null, campaign_shares: [{ campaign_id: idOf('Mayo'), amount_cents: 90000 }, { campaign_id: idOf('Volantes'), amount_cents: 30000 }] },
    ])
  })

  it('lets only the person who imported it open the copy', async () => {
    const { workspaceId, clinicIds } = await importWorkspace(await exportWorkspace('ws', owner), 'someone')
    const members = fakeConvex.rows('workspace_users').filter((row) => row.workspace_id === workspaceId)
    expect(members).toMatchObject([{ user_id: 'someone', role: 'owner', allowed_clinics: clinicIds, is_active: true }])
    expect(fakeConvex.rows('clinic_users').map((row) => row.user_id)).toEqual(['someone', 'someone'])
    expect(fakeConvex.rows('workspaces').find((row) => row.id === workspaceId)).toMatchObject({ owner_id: 'someone', status: 'active' })
    expect(fakeConvex.rows('invitations')).toHaveLength(1)
    expect(fakeConvex.rows('push_subscriptions')).toHaveLength(1)
  })

  it('leaves nothing behind when it fails in the middle', async () => {
    const bundle = await exportWorkspace('ws', owner)
    const patient = clinicCalled(bundle, 'Centro').patients as Array<Record<string, unknown>>
    for (let index = 0; index < 1500; index += 1) patient.push({ id: `extra-${index}`, clinic_id: 'a', first_name: 'Más' })
    const before = fakeConvex.dump()
    fakeConvex.failOnBatch(2)
    await expect(importWorkspace(bundle, 'owner')).rejects.toThrow('connection lost')
    expect(fakeConvex.dump()).toEqual(before)
  })

  it('stores in the new clinic whatever clinic or owner the rows of the file say', async () => {
    const bundle = await exportWorkspace('ws', owner)
    clinicCalled(bundle, 'Norte').patients = [{ id: 'x', clinic_id: 'z', first_name: 'Intrusa' }, { id: 'y', first_name: 'Suelta' }]
    bundle.data.workspace.owner_id = 'victim'
    const { clinicIds, workspaceId } = await importWorkspace(bundle, 'owner')
    const stored = fakeConvex.rows('patients').filter((row) => ['Intrusa', 'Suelta'].includes(String(row.first_name)))
    expect(stored.map((row) => clinicIds.includes(String(row.clinic_id)))).toEqual([true, true])
    expect(fakeConvex.rows('workspaces').find((row) => row.id === workspaceId)?.owner_id).toBe('owner')
  })

  it('exports only the clinics where the person can do it, without any key', async () => {
    const names = async (userId: string) => {
      const { data, metadata } = await exportWorkspace('ws', { userId, userEmail: `${userId}@laralis.test` })
      return [...data.clinics.map(({ clinic }) => clinic.name), metadata.skippedClinics]
    }
    expect(await names('admin')).toEqual(['Norte', 1])
    // Entering a clinic is not enough, unless the workspace is theirs
    fakeConvex.seed('workspace_users', [
      { id: 'w2', workspace_id: 'ws', user_id: 'admin', role: 'admin', is_active: true, allowed_clinics: [] },
    ])
    cannotExport.add('a')
    expect(await names('admin')).toEqual(['Norte', 1])
    expect(await names('owner')).toEqual(['Centro', 'Norte', 0])
    cannotExport.clear()
    // A clinic that is turned off also has data
    fakeConvex.seed('clinics', [{ id: 'b', workspace_id: 'ws', name: 'Norte', is_active: false }])
    expect(await names('owner')).toEqual(['Centro', 'Norte', 0])
    const text = JSON.stringify(await exportWorkspace('ws', owner))
    for (const secret of ['KEY', 'INVITE', 'GOOGLE', 'https://push', 'Ajena']) expect(text).not.toContain(secret)
  })

  it('tells what is wrong with a file', async () => {
    const bundle = await exportWorkspace('ws', owner)
    const changed = (change: (copy: ExportBundle) => void) => {
      const copy = structuredClone(bundle)
      change(copy)
      return findProblem(copy)
    }
    expect(findProblem(null)).toBe('NOT_A_BACKUP')
    expect(findProblem({ metadata: {}, data: {} })).toBe('NOT_A_BACKUP')
    expect(changed((copy) => (copy.metadata.version = '3.0.0'))).toBe('NEWER_VERSION')
    expect(changed((copy) => (clinicCalled(copy, 'Centro').clinic.name = 'Otra'))).toBe('DAMAGED')
    expect(changed((copy) => (copy.data.clinics[0] = {} as never))).toBe('NOT_A_BACKUP')
    expect(changed((copy) => { copy.data.clinics = []; copy.metadata.checksum = checksumOf(copy.data) })).toBe('NO_CLINICS')
  })

  it('still reads the files of the first version', async () => {
    const bundle = await exportWorkspace('ws', owner)
    const old = structuredClone(bundle)
    old.metadata = { ...old.metadata, version: '1.0.0', checksum: 'the same for every file' }
    const clinic = clinicCalled(old, 'Centro')
    clinic[bundleKey('settings_time')] = (clinic.settingsTime as unknown[])[0]
    delete clinic.quotes
    expect(findProblem(old)).toBeNull()
    const { recordsImported } = await importWorkspace(old, 'owner')
    expect(recordsImported).toMatchObject({ settings_time: 1, patients: 3 })
  })
})
