import { beforeEach, describe, expect, it } from 'vitest'
import { userHasClinicAccess, userHasPermission } from '../authBridge'
import { forRequest } from './access'
import {
  accessibleWorkspaces,
  canEnterClinic,
  defaultClinicId,
  hasPermission,
  isClinicMember,
  type AccessSnapshot,
} from './accessRules'
import { createFakeCtx, runHandler } from './fakeDb.test-helper'

const secret = 'test-secret'
const PERMISSIONS = ['patients.view', 'patients.delete', 'expenses.view', 'workspace.delete', 'unknown.action', 'malformed']

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = secret
})

const grant = (role: string, scope: string, key: string, allowed: boolean) => {
  const [resource, action] = key.split('.')
  return { id: `${role}:${scope}:${key}`, legacyId: `${role}:${scope}:${key}`, role, scope, resource, action, allowed }
}

/** The clinic of the seed data: one workspace with two clinics, plus somebody else's workspace. */
function seed(overrides: Record<string, any[]> = {}): Record<string, Record<string, any>[]> {
  const row = (id: string, rest: object) => ({ id, legacyId: id, ...rest })
  return {
    supabase_auth_users: [row('owner', { email: 'owner@laralis.test', user_metadata: { full_name: 'Dueña' } })],
    workspaces: [row('w1', { owner_id: 'owner', status: 'active' }), row('w2', { owner_id: 'other-owner', status: 'active' })],
    clinics: [
      row('a', { workspace_id: 'w1', is_active: true }),
      row('b', { workspace_id: 'w1', is_active: true }),
      row('c', { workspace_id: 'w2', is_active: true }),
    ],
    workspace_users: [
      row('m1', { workspace_id: 'w1', user_id: 'owner', role: 'owner', is_active: true, allowed_clinics: [] }),
      row('m2', { workspace_id: 'w1', user_id: 'assistant', role: 'editor', is_active: true, allowed_clinics: ['a'] }),
      row('m3', { workspace_id: 'w1', user_id: 'viewer', role: 'viewer', is_active: true, allowed_clinics: ['a'] }),
      row('m4', { workspace_id: 'w2', user_id: 'other-owner', role: 'owner', is_active: true }),
      row('m5', { workspace_id: 'w1', user_id: 'removed', role: 'editor', is_active: false, allowed_clinics: [] }),
    ],
    workspace_members: [
      row('l1', { workspace_id: 'w1', user_id: 'owner', role: 'owner' }),
      row('l2', { workspace_id: 'w1', user_id: 'assistant', role: 'editor', is_active: true }),
      row('l3', { workspace_id: 'w1', user_id: 'removed', role: 'editor', is_active: true }),
    ],
    clinic_users: [
      row('c1', { clinic_id: 'a', user_id: 'assistant', role: 'assistant', is_active: true }),
      row('c2', { clinic_id: 'a', user_id: 'viewer', role: 'viewer', is_active: true }),
      row('c3', { clinic_id: 'a', user_id: 'removed', role: 'assistant', is_active: false }),
    ],
    role_permissions: [
      grant('editor', 'workspace', 'patients.view', true),
      grant('editor', 'workspace', 'patients.delete', true),
      grant('editor', 'workspace', 'expenses.view', false),
      grant('assistant', 'clinic', 'patients.view', true),
      grant('assistant', 'clinic', 'patients.delete', false),
      grant('viewer', 'workspace', 'patients.view', true),
      grant('viewer', 'clinic', 'patients.view', true),
      grant('viewer', 'clinic', 'patients.delete', false),
    ],
    custom_role_templates: [],
    ...overrides,
  }
}

const workspaceIds = (access: AccessSnapshot) => accessibleWorkspaces(access).map((row) => row.id)
const accessOf = (ctx: unknown, userId: string): Promise<AccessSnapshot> => runHandler(forRequest, ctx, { secret, userId })

describe('access rules by role', () => {
  it('lets the owner enter both clinics and do everything', async () => {
    const access = await accessOf(createFakeCtx(seed()), 'owner')
    expect(access.email).toBe('owner@laralis.test')
    expect(access.userMetadata).toEqual({ full_name: 'Dueña' })
    expect(['a', 'b', 'c'].map((id) => canEnterClinic(access, id))).toEqual([true, true, false])
    expect(hasPermission(access, 'b', 'patients.delete')).toBe(true)
    expect(hasPermission(access, 'c', 'patients.view')).toBe(false)
    expect(workspaceIds(access)).toEqual(['w1'])
  })

  it('keeps an assistant inside the clinics allowed to her, even with an unrestricted legacy row', async () => {
    const access = await accessOf(createFakeCtx(seed()), 'assistant')
    expect(['a', 'b', 'c'].map((id) => canEnterClinic(access, id))).toEqual([true, false, false])
    expect(hasPermission(access, 'a', 'patients.view')).toBe(true)
    // The clinic role says no although the workspace role says yes.
    expect(hasPermission(access, 'a', 'patients.delete')).toBe(false)
    expect(hasPermission(access, 'b', 'patients.view')).toBe(false)
  })

  it('denies what the role does not grant', async () => {
    const access = await accessOf(createFakeCtx(seed()), 'viewer')
    expect(hasPermission(access, 'a', 'patients.view')).toBe(true)
    expect(hasPermission(access, 'a', 'patients.delete')).toBe(false)
    expect(hasPermission(access, 'a', 'expenses.view')).toBe(false)
  })

  it('gives nothing to the owner of another workspace, to a stranger or to a removed member', async () => {
    const ctx = createFakeCtx(seed())
    for (const userId of ['other-owner', 'stranger', 'removed']) {
      const access = await accessOf(ctx, userId)
      expect([canEnterClinic(access, 'a'), canEnterClinic(access, 'b')], userId).toEqual([false, false])
      expect(hasPermission(access, 'a', 'patients.view'), userId).toBe(false)
      expect(workspaceIds(access).includes('w1'), userId).toBe(false)
    }
  })

  it('carries whether the clinic marks its appointments as done, without its credentials, and only to its own team', async () => {
    const tables = seed()
    Object.assign(tables.clinics[0], { auto_complete_appointments: true, notification_settings: { api_key: 'secret' } })
    const ctx = createFakeCtx(tables)
    const ofClinic = async (userId: string) => (await accessOf(ctx, userId)).clinics.find(({ id }) => id === 'a')
    expect(await ofClinic('owner')).toMatchObject({ auto_complete_appointments: true })
    expect(await ofClinic('owner')).not.toHaveProperty('notification_settings')
    for (const userId of ['other-owner', 'stranger']) expect(await ofClinic(userId), userId).toBeUndefined()
  })

  it('still accepts a member who only exists in the legacy table', async () => {
    const access = await accessOf(createFakeCtx(seed({ workspace_users: [] })), 'assistant')
    expect(canEnterClinic(access, 'b')).toBe(true)
    expect(workspaceIds(access)).toEqual(['w1'])
  })

  it('starts in a clinic that is in use, not in an archived or deleted one', async () => {
    const tables = seed()
    tables.workspaces.unshift({ id: 'w0', legacyId: 'w0', owner_id: 'owner', status: 'archived' })
    tables.clinics.unshift(
      { id: 'old', legacyId: 'old', workspace_id: 'w0', is_active: true },
      { id: 'closed', legacyId: 'closed', workspace_id: 'w1', is_active: false }
    )
    const access = await accessOf(createFakeCtx(tables), 'owner')
    expect(defaultClinicId(access)).toBe('a')
  })

  it('opens the newest finished workspace and its first clinic by name, in whatever order they were imported', async () => {
    const row = (id: string, rest: object) => ({ id, legacyId: id, ...rest })
    const tables = seed({
      workspaces: [
        row('old', { owner_id: 'owner', status: 'active', created_at: '2025-02-01T10:00:00Z' }),
        row('unfinished', { owner_id: 'owner', onboarding_completed: false, created_at: '2026-05-01T10:00:00Z' }),
        row('new', { owner_id: 'owner', onboarding_completed: true, created_at: '2026-01-01T10:00:00Z' }),
      ],
      clinics: [
        row('alameda', { workspace_id: 'old', name: 'Alameda' }),
        row('abeto', { workspace_id: 'unfinished', name: 'Abeto' }),
        row('zocalo', { workspace_id: 'new', name: 'Zócalo' }),
        row('centro', { workspace_id: 'new', name: 'Centro' }),
      ],
    })
    const access = await accessOf(createFakeCtx(tables), 'owner')
    expect(workspaceIds(access)).toEqual(['unfinished', 'new', 'old'])
    expect(defaultClinicId(access)).toBe('centro')
  })
})

describe('forRequest', () => {
  it('refuses a caller without the server secret', async () => {
    await expect(runHandler(forRequest, createFakeCtx(seed()), { secret: 'wrong', userId: 'owner' })).rejects.toThrow('Unauthorized')
  })

  it('answers for the verified session and maps it to the id used by the memberships', async () => {
    const tables = { users: [{ email: 'new@laralis.test', legacyId: 'owner' }, { email: 'native@laralis.test' }], ...seed() }
    const migrated = await runHandler(forRequest, createFakeCtx(tables, 'users:1|session'), { secret })
    expect(migrated).toMatchObject({ userId: 'owner', email: 'new@laralis.test' })
    const native = await runHandler(forRequest, createFakeCtx(tables, 'users:2|session'), { secret })
    expect(native).toMatchObject({ userId: 'users:2', email: 'native@laralis.test', clinics: [] })
    expect(await runHandler(forRequest, createFakeCtx(tables), { secret })).toBeNull()
    expect(await runHandler(forRequest, createFakeCtx(tables, 'users:99|session'), { secret })).toBeNull()
  })

  it('knows the name of who has just registered, until they write their own profile', async () => {
    const users = [{ email: 'paola@laralis.test', name: 'Paola Nueva' }, { email: 'owner@laralis.test', legacyId: 'owner', name: 'Otra' }]
    const signedIn = (tables: Record<string, any[]>, subject: string) =>
      runHandler(forRequest, createFakeCtx(tables, `${subject}|session`), { secret })
    expect((await signedIn({ users, ...seed() }, 'users:1')).userMetadata).toEqual({ full_name: 'Paola Nueva' })

    const profile = { id: 'users:1', legacyId: 'users:1', user_metadata: { full_name: 'Paola N.', phone: '555' } }
    const edited = await signedIn({ users, ...seed({ supabase_auth_users: [profile] }) }, 'users:1')
    expect(edited.userMetadata).toEqual(profile.user_metadata)
    expect((await signedIn({ users, ...seed() }, 'users:2')).userMetadata).toEqual({ full_name: 'Dueña' })
  })

  it('never returns clinic settings, where the messaging credentials live', async () => {
    const tables = seed()
    Object.assign(tables.clinics[0], { notification_settings: { sms: { twilio_auth_token: 'private' } } })
    const access = await accessOf(createFakeCtx(tables), 'owner')
    expect(access.clinics).toHaveLength(2)
    expect(JSON.stringify(access)).not.toContain('private')
  })

  it('reads the same rows no matter how many other clinics exist', async () => {
    const small = createFakeCtx(seed())
    await accessOf(small, 'assistant')
    const tables = seed()
    for (let index = 0; index < 500; index += 1) {
      const id = `x${index}`
      tables.workspaces.push({ id, legacyId: id, owner_id: id, status: 'active' })
      tables.clinics.push({ id: `clinic-${id}`, legacyId: `clinic-${id}`, workspace_id: id, is_active: true })
      tables.workspace_users.push({ id: `m-${id}`, legacyId: `m-${id}`, workspace_id: id, user_id: id, role: 'owner', is_active: true, allowed_clinics: [] })
    }
    const large = createFakeCtx(tables)
    await accessOf(large, 'assistant')
    expect(large.reads.rows).toBe(small.reads.rows)
  })
})

describe('parity with the queries it replaces', () => {
  // Small deterministic generator, so a failure can be repeated.
  function generator(seedValue: number) {
    let state = seedValue
    const next = () => ((state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    return { pick: <T>(items: T[]): T => items[Math.floor(next() * items.length)], chance: (p: number) => next() < p }
  }

  const encode = (key: string) => key.replace('.', '_u2e_')

  function randomTables(random: ReturnType<typeof generator>) {
    const users = ['u1', 'u2', 'u3']
    const flags = () => {
      const map: Record<string, unknown> = {}
      for (const key of PERMISSIONS.slice(0, 4)) if (random.chance(0.25)) map[encode(key)] = random.pick([true, false, 'true', 'false', null])
      return random.pick([map, map, null, undefined])
    }
    const active = () => random.pick([true, true, true, false, undefined])
    const allowed = () => random.pick([undefined, null, [], ['a'], ['a', 'b'], ['c']])
    const templates = [undefined, null, 't1', 't2', 'missing']
    const rows = (count: number, build: (index: number) => object) =>
      Array.from({ length: count }, (_, index) => ({ id: `r${index}`, legacyId: `r${index}`, ...build(index) }))
    return {
      workspaces: ['w1', 'w2'].map((id) => ({ id, legacyId: id, owner_id: random.pick(users) })),
      clinics: ['a', 'b', 'c'].map((id) => ({ id, legacyId: id, workspace_id: random.pick(['w1', 'w2', undefined]), is_active: true })),
      workspace_users: rows(5, () => ({
        workspace_id: random.pick(['w1', 'w2']),
        user_id: random.pick(users),
        role: random.pick(['owner', 'super_admin', 'admin', 'editor', 'viewer']),
        is_active: active(),
        allowed_clinics: allowed(),
        custom_permissions: flags(),
        custom_role_id: random.pick(templates),
      })),
      clinic_users: rows(5, () => ({
        clinic_id: random.pick(['a', 'b', 'c']),
        user_id: random.pick(users),
        role: random.pick(['admin', 'doctor', 'viewer', null]),
        is_active: active(),
        custom_permissions: flags(),
        custom_role_id: random.pick(templates),
      })),
      custom_role_templates: ['t1', 't2'].map((id) => ({
        id,
        legacyId: id,
        scope: random.pick(['workspace', 'clinic']),
        base_role: random.pick(['editor', 'doctor', 'viewer', null]),
        permissions: flags(),
        is_active: active(),
      })),
      role_permissions: ['admin', 'editor', 'viewer', 'doctor'].flatMap((role) =>
        ['workspace', 'clinic'].flatMap((scope) =>
          PERMISSIONS.slice(0, 4).filter(() => random.chance(0.7)).map((key) => grant(role, scope, key, random.chance(0.5)))
        )
      ),
    }
  }

  it('decides exactly the same over 400 random clinics', async () => {
    let checked = 0
    let granted = 0
    for (let round = 1; round <= 400; round += 1) {
      const ctx = createFakeCtx(randomTables(generator(round * 7919)))
      for (const userId of ['u1', 'u2', 'u3']) {
        const access = await accessOf(ctx, userId)
        for (const clinicId of ['a', 'b', 'c', 'missing']) {
          const label = `round ${round}, user ${userId}, clinic ${clinicId}`
          const member = await runHandler(userHasClinicAccess, ctx, { secret, userId, clinicId })
          expect(isClinicMember(access, clinicId), label).toBe(member)
          // Entering a clinic never asks for more than the membership rule does.
          if (member) expect(canEnterClinic(access, clinicId), label).toBe(true)
          for (const permission of PERMISSIONS) {
            const expected = await runHandler(userHasPermission, ctx, { secret, userId, clinicId, permission })
            expect(hasPermission(access, clinicId, permission), `${label}, ${permission}`).toBe(expected)
            checked += 1
            if (expected) granted += 1
          }
        }
      }
    }
    expect(checked).toBe(400 * 3 * 4 * PERMISSIONS.length)
    expect(granted).toBeGreaterThan(1000)
  })
})
