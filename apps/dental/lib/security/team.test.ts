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
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    mocks.permissions.has(permission) ? null : new Response('no', { status: 403 }),
}))

import { teamActor } from './team'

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
