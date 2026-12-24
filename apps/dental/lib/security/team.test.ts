import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

const mocks = vi.hoisted(() => ({
  context: { userId: 'admin', clinicId: 'centro' } as Record<string, unknown>,
  permissions: new Set<string>(),
}))

vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async () => mocks.context,
  getClinicIdFromCookies: () => null,
  setClinicIdCookie: () => {},
}))
vi.mock('@/lib/permissions', () => ({
  userHasPermission: async (_user: string, _clinic: string, permission: string) => mocks.permissions.has(permission),
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    mocks.permissions.has(permission) ? null : new Response('no', { status: 403 }),
}))

import { checkGrant, teamActor, type Grant, type TeamActor } from './team'

const answer = async (result: object) =>
  'error' in result
    ? { status: (result.error as Response).status, ...(await (result.error as Response).json()) }
    : result

beforeEach(() => {
  mocks.context = { userId: 'admin', clinicId: 'centro' }
  mocks.permissions = new Set(['team.view', 'team.invite', 'patients.view'])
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
})
