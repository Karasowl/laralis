import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

const mocks = vi.hoisted(() => ({
  context: { userId: 'admin', clinicId: 'centro' } as Record<string, unknown>,
  permissions: new Set<string>(),
  /** Clinics where somebody has other permissions. */
  byClinic: {} as Record<string, Set<string>>,
}))
const has = (clinic: string, permission: string) => (mocks.byClinic[clinic] ?? mocks.permissions).has(permission)

vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async () => mocks.context,
  getClinicIdFromCookies: () => null,
  setClinicIdCookie: () => {},
}))
vi.mock('@/lib/permissions', () => ({
  userHasPermission: async (_user: string, clinic: string, permission: string) => has(clinic, permission),
  forbiddenIfMissingPermission: async (_user: string, clinic: string, permission: string) =>
    has(clinic, permission) ? null : new Response('no', { status: 403 }),
}))

import { checkGrant, holdsEverywhere, teamActor, type Grant, type TeamActor } from './team'

const answer = async (result: object) =>
  'error' in result
    ? { status: (result.error as Response).status, ...(await (result.error as Response).json()) }
    : result

beforeEach(() => {
  mocks.context = { userId: 'admin', clinicId: 'centro' }
  mocks.permissions = new Set(['team.view', 'team.invite', 'patients.view'])
  mocks.byClinic = {}
  fakeConvex.reset()
  fakeConvex.seed('workspaces', [
    { id: 'ws', owner_id: 'owner' },
    { id: 'other', owner_id: 'stranger' },
  ])
  fakeConvex.seed('clinics', [
    { id: 'centro', workspace_id: 'ws', name: 'Centro' },
    { id: 'norte', workspace_id: 'ws', name: 'Norte' },
    { id: 'ajena', workspace_id: 'other', name: 'Ajena' },
  ])
  fakeConvex.seed('workspace_users', [
    { id: 'm-owner', workspace_id: 'ws', user_id: 'owner', role: 'owner', is_active: true, allowed_clinics: [] },
    { id: 'm-admin', workspace_id: 'ws', user_id: 'admin', role: 'admin', is_active: true, allowed_clinics: ['centro'] },
    { id: 'm-old', workspace_id: 'ws', user_id: 'old', role: 'admin', is_active: false, allowed_clinics: [] },
  ])
  fakeConvex.seed('custom_role_templates', [
    { id: 'r-ok', workspace_id: 'ws', scope: 'clinic', base_role: 'assistant', permissions: { 'patients.view': true, 'expenses.view': false } },
    { id: 'r-money', workspace_id: 'ws', scope: 'clinic', base_role: 'assistant', permissions: { 'expenses.view': true } },
    { id: 'r-other', workspace_id: 'other', scope: 'clinic', permissions: {} },
    { id: 'r-off', workspace_id: 'ws', scope: 'clinic', permissions: {}, is_active: false },
  ])
})

describe('teamActor', () => {
  it('resolves the person, the workspace and the membership', async () => {
    expect(await teamActor('team.view')).toMatchObject({ userId: 'admin', workspaceId: 'ws', isSuperUser: false })
    mocks.context = { userId: 'owner', clinicId: 'centro' }
    expect(await teamActor('team.view')).toMatchObject({ isSuperUser: true })
  })

  it('refuses another clinic, another workspace, a missing permission and who left the team', async () => {
    expect(await answer(await teamActor('team.view', { clinicId: 'ajena' }))).toMatchObject({ status: 403 })
    expect(await answer(await teamActor('team.view', { workspaceId: 'other' }))).toMatchObject({ status: 403 })
    expect(((await teamActor('team.edit_roles')) as { error: Response }).error.status).toBe(403)
    mocks.context = { userId: 'old', clinicId: 'centro' }
    expect(await answer(await teamActor('team.view'))).toMatchObject({ status: 403, code: 'ACCESS_DENIED' })
  })
})

describe('checkGrant', () => {
  const check = async (grant: Partial<Grant>, userId = 'admin') => {
    mocks.context = { userId, clinicId: 'centro' }
    const actor = (await teamActor('team.invite')) as TeamActor
    return answer(await checkGrant(actor, { scope: 'clinic', role: 'assistant', ...grant }))
  }

  it('never gives access to a clinic that the person cannot open', async () => {
    expect(await check({ clinicIds: ['ajena'] })).toMatchObject({ status: 403, code: 'CLINIC_NOT_ALLOWED' })
    expect(await check({ clinicIds: ['norte'] })).toMatchObject({ status: 403, code: 'CLINIC_NOT_ALLOWED' })
    expect(await check({ clinicIds: ['ajena'] }, 'owner')).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await check({ clinicIds: ['centro'] })).toEqual({ clinicIds: ['centro'] })
  })

  it('limits "all clinics" to the clinics of who gives them', async () => {
    expect(await check({ clinicIds: [] })).toEqual({ clinicIds: ['centro'] })
    expect(await check({ clinicIds: [] }, 'owner')).toEqual({ clinicIds: [] })
  })

  it('never gives a permission that the person does not have', async () => {
    expect(await check({ permissions: { 'patients.view': true, 'expenses.view': false } })).toEqual({ clinicIds: ['centro'] })
    expect(await check({ permissions: { 'expenses.view': true, 'team.edit_roles': true } })).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT',
      permissions: ['expenses.view', 'team.edit_roles'],
    })
    expect(await check({ customRoleId: 'r-money' })).toMatchObject({ code: 'CANNOT_GRANT', permissions: ['expenses.view'] })
    expect(await check({ customRoleId: 'r-ok' })).toEqual({ clinicIds: ['centro'] })
    expect(await check({ permissions: { 'expenses.view': true } }, 'owner')).toEqual({ clinicIds: [] })
  })

  it('only lets an administrator name another one', async () => {
    expect(await check({ role: 'admin' })).toEqual({ clinicIds: ['centro'] })
    fakeConvex.seed('workspace_users', [
      { id: 'm-admin', workspace_id: 'ws', user_id: 'admin', role: 'editor', is_active: true, allowed_clinics: [] },
    ])
    expect(await check({ role: 'admin' })).toMatchObject({ code: 'CANNOT_GRANT' })
  })

  it('only accepts active custom roles of the same workspace and scope', async () => {
    for (const customRoleId of ['r-other', 'r-off', 'missing']) {
      expect(await check({ customRoleId }, 'owner')).toMatchObject({ status: 400, code: 'CUSTOM_ROLE_NOT_FOUND' })
    }
    expect(await check({ customRoleId: 'r-ok', scope: 'workspace' }, 'owner')).toMatchObject({ code: 'CUSTOM_ROLE_NOT_FOUND' })
  })

  describe('counts what a role includes, and not only what is written out', () => {
    const roles = (scope: string, role: string, permissions: Record<string, boolean>) =>
      Object.entries(permissions).map(([permission, allowed]) => {
        const [resource, action] = permission.split('.')
        return { id: `${scope}-${role}-${permission}`, scope, role, resource, action, allowed }
      })

    beforeEach(() => {
      fakeConvex.seed('role_permissions', [
        ...roles('workspace', 'admin', { 'patients.view': true, 'expenses.view': true, 'lara.use_query_mode': false }),
        ...roles('workspace', 'editor', { 'patients.view': true, 'expenses.view': false }),
        ...roles('clinic', 'doctor', { 'patients.view': true, 'expenses.view': true, 'lara.use_query_mode': true }),
        ...roles('clinic', 'assistant', { 'patients.view': true }),
      ])
    })

    it('does not give back through another person what the owner took away', async () => {
      const taken = { code: 'CANNOT_GRANT', permissions: ['expenses.view'] }
      expect(await check({ scope: 'workspace', role: 'admin' })).toMatchObject(taken)
      expect(await check({ role: 'doctor' })).toMatchObject(taken)
      // Without that permission it is fine
      expect(await check({ role: 'doctor', permissions: { 'expenses.view': false } })).toEqual({ clinicIds: ['centro'] })
      expect(await check({ role: 'assistant' })).toEqual({ clinicIds: ['centro'] })
    })

    it('lets an administrator hire a doctor, who can do some things that administrators never could', async () => {
      mocks.permissions.add('expenses.view')
      expect(await check({ role: 'doctor' })).toEqual({ clinicIds: ['centro'] })
      expect(await check({ scope: 'workspace', role: 'admin' })).toEqual({ clinicIds: ['centro'] })
      // But not to write that permission out for somebody
      expect(await check({ permissions: { 'lara.use_query_mode': true } })).toMatchObject({
        code: 'CANNOT_GRANT',
        permissions: ['lara.use_query_mode'],
      })
    })

    it('counts as given what stops being forbidden, also in the role that one has', async () => {
      const current = { id: 'r', role: 'admin', custom_permissions: { 'expenses.view': false } }
      const edit = (change: Partial<Grant>) => check({ scope: 'workspace', role: undefined, current, ...change })
      expect(await edit({ permissions: {} })).toMatchObject({ code: 'CANNOT_GRANT', permissions: ['expenses.view'] })
      expect(await edit({ permissions: null })).toMatchObject({ code: 'CANNOT_GRANT' })
      expect(await edit({ permissions: { 'expenses.view': false, 'patients.view': false } })).not.toHaveProperty('code')
      expect(await edit({})).not.toHaveProperty('code')
    })
  })

  it('does not use in a clinic a permission that the person has in another one', async () => {
    fakeConvex.seed('workspace_users', [
      { id: 'm-admin', workspace_id: 'ws', user_id: 'admin', role: 'editor', is_active: true, allowed_clinics: [] },
    ])
    mocks.byClinic = { norte: new Set(['patients.view']) }
    expect(await check({ clinicIds: ['norte'] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await check({ clinicIds: [] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await check({ clinicIds: ['centro'] })).toEqual({ clinicIds: ['centro'] })
    // Inviting in both, but only seeing the expenses of one
    mocks.permissions.add('expenses.view')
    mocks.byClinic = { norte: new Set(['team.invite', 'patients.view']) }
    expect(await check({ clinicIds: ['centro', 'norte'], permissions: { 'expenses.view': true } })).toMatchObject({
      code: 'CANNOT_GRANT',
      permissions: ['expenses.view'],
    })
  })

  it('never turns "my clinics" into "all of them" when none of mine is open', async () => {
    fakeConvex.seed('clinics', [{ id: 'centro', workspace_id: 'ws', name: 'Centro', is_active: false }])
    mocks.byClinic = { norte: new Set() }
    expect(await check({ scope: 'workspace', role: 'viewer', clinicIds: [] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
  })
})

describe('holdsEverywhere', () => {
  it('asks for the permission in every clinic of the other person', async () => {
    mocks.byClinic = { norte: new Set() }
    const actor = (await teamActor('team.invite')) as TeamActor
    expect(await holdsEverywhere(actor, ['centro'])).toBe(true)
    expect(await holdsEverywhere(actor, ['centro', 'norte'])).toBe(false)
    // An empty list means all, and a clinic that no longer exists does not count
    expect(await holdsEverywhere(actor, [])).toBe(false)
    expect(await holdsEverywhere(actor, ['centro', 'deleted'])).toBe(true)
    mocks.context = { userId: 'owner', clinicId: 'centro' }
    expect(await holdsEverywhere((await teamActor('team.invite')) as TeamActor, [])).toBe(true)
  })
})
