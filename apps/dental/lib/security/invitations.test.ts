import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

const lost = vi.hoisted(() => new Set<string>())

vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({}))
vi.mock('@/lib/permissions', () => ({
  userHasPermission: async (_user: string, _clinic: string, permission: string) => !lost.has(permission),
}))

import { isInvitationBacked } from './invitations'

const invitation = (values: object = {}) =>
  ({
    id: 'i',
    workspace_id: 'ws',
    invited_by: 'admin',
    role: 'admin',
    clinic_id: null,
    clinic_ids: ['centro'],
    ...values,
  }) as never
const setAuthor = (values: object) =>
  fakeConvex.seed('workspace_users', [
    { id: 'm', workspace_id: 'ws', user_id: 'admin', role: 'admin', is_active: true, allowed_clinics: [], ...values },
  ])

beforeEach(() => {
  lost.clear()
  fakeConvex.reset()
  fakeConvex.seed('workspaces', [{ id: 'ws', owner_id: 'owner' }])
  fakeConvex.seed('clinics', [
    { id: 'centro', workspace_id: 'ws', name: 'Centro' },
    { id: 'norte', workspace_id: 'ws', name: 'Norte' },
  ])
  fakeConvex.seed('role_permissions', [
    { id: '1', scope: 'workspace', role: 'admin', resource: 'expenses', action: 'view', allowed: true },
  ])
  setAuthor({})
})

describe('an invitation when it is accepted', () => {
  it('is worth what its author can still give', async () => {
    expect(await isInvitationBacked(invitation())).toBe(true)
    // One of its clinics was deleted since
    expect(await isInvitationBacked(invitation({ clinic_ids: ['centro', 'deleted'] }))).toBe(true)
    expect(await isInvitationBacked(invitation({ invited_by: 'owner' }))).toBe(true)
  })

  it('is worth nothing when its author left, lost what it gives, or no longer enters its clinic', async () => {
    lost.add('expenses.view')
    expect(await isInvitationBacked(invitation())).toBe(false)
    lost.clear()
    setAuthor({ allowed_clinics: ['norte'] })
    expect(await isInvitationBacked(invitation())).toBe(false)
    setAuthor({ is_active: false })
    expect(await isInvitationBacked(invitation())).toBe(false)
    expect(await isInvitationBacked(invitation({ invited_by: null }))).toBe(false)
  })
})
