import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({}))
vi.mock('@/lib/permissions', () => ({}))

import { fakeConvexServer } from '@/tests/helpers/fake-convex'
import {
  acceptInvitation,
  addToClinic,
  removeFromClinic,
  removeFromWorkspace,
  updateWorkspaceMember,
} from './team-members'

const row = (table: string, id: string) => fakeConvex.rows(table).find((candidate) => candidate.id === id) as never
const canOpen = (clinicId: string) => fakeConvexServer.convexUserHasClinicAccess('ana', clinicId)
const invitation = (values: object) => ({ id: 'i', workspace_id: 'ws', email: 'ana@laralis.test', ...values })

function seedMember(allowedClinics: string[], clinicRows = ['centro', 'norte']) {
  fakeConvex.seed('workspace_users', [
    { id: 'wu', workspace_id: 'ws', user_id: 'ana', role: 'editor', is_active: true, allowed_clinics: allowedClinics },
  ])
  fakeConvex.seed('workspace_members', [{ id: 'wm', workspace_id: 'ws', user_id: 'ana', is_active: true }])
  fakeConvex.seed(
    'clinic_users',
    clinicRows.map((clinic) => ({ id: `cu-${clinic}`, clinic_id: clinic, user_id: 'ana', role: 'assistant', is_active: true }))
  )
}

beforeEach(() => {
  vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'test')
  fakeConvex.reset()
  fakeConvex.seed('clinics', [
    { id: 'centro', workspace_id: 'ws' },
    { id: 'norte', workspace_id: 'ws' },
    { id: 'ajena', workspace_id: 'other' },
  ])
  fakeConvex.seed('push_subscriptions', [
    { id: 'phone', clinic_id: 'centro', user_id: 'ana', is_active: true },
    { id: 'other-phone', clinic_id: 'centro', user_id: 'luis', is_active: true },
  ])
})

describe('removing somebody', () => {
  it('closes every way in when they leave the workspace', async () => {
    seedMember([])
    await removeFromWorkspace(row('workspace_users', 'wu'))
    expect(await canOpen('centro')).toBe(false)
    expect(await canOpen('norte')).toBe(false)
    expect(row('workspace_members', 'wm')).toMatchObject({ is_active: false })
    expect(row('push_subscriptions', 'phone')).toMatchObject({ is_active: false })
    expect(row('push_subscriptions', 'other-phone')).toMatchObject({ is_active: true })
  })

  it('changes nothing when it fails', async () => {
    seedMember([])
    const before = fakeConvex.dump()
    fakeConvex.failOnBatch(1)
    await expect(removeFromWorkspace(row('workspace_users', 'wu'))).rejects.toThrow()
    expect(fakeConvex.dump()).toEqual(before)
  })

  it('closes one clinic and keeps the others', async () => {
    seedMember([])
    await removeFromClinic(row('clinic_users', 'cu-centro'), 'ws')
    expect(await canOpen('centro')).toBe(false)
    expect(await canOpen('norte')).toBe(true)
    expect(row('workspace_users', 'wu')).toMatchObject({ is_active: true, allowed_clinics: ['norte'] })
  })

  it('does not open every clinic by leaving the list empty', async () => {
    seedMember(['centro'], ['centro'])
    await removeFromClinic(row('clinic_users', 'cu-centro'), 'ws')
    expect(await canOpen('centro')).toBe(false)
    expect(await canOpen('norte')).toBe(false)
    expect(row('workspace_users', 'wu')).toMatchObject({ is_active: false })
  })
})

describe('changing a member', () => {
  it('closes the clinics that are no longer allowed', async () => {
    seedMember([])
    await updateWorkspaceMember(row('workspace_users', 'wu'), { role: 'viewer', allowed_clinics: ['norte'] })
    expect(await canOpen('centro')).toBe(false)
    expect(await canOpen('norte')).toBe(true)
    expect(row('workspace_users', 'wu')).toMatchObject({ role: 'viewer' })
  })

  it('brings somebody back to a clinic with the new role', async () => {
    seedMember(['norte'], ['norte'])
    fakeConvex.seed('clinic_users', [
      { id: 'old', clinic_id: 'centro', user_id: 'ana', role: 'admin', is_active: false, custom_permissions: { 'team.edit_roles': true } },
    ])
    await addToClinic(row('workspace_users', 'wu'), 'centro', { role: 'receptionist' })
    expect(fakeConvex.rows('clinic_users').filter((member) => member.clinic_id === 'centro')).toHaveLength(1)
    expect(row('clinic_users', 'old')).toMatchObject({ is_active: true, role: 'receptionist', custom_permissions: null })
    expect(row('workspace_users', 'wu')).toMatchObject({ allowed_clinics: ['norte', 'centro'] })
  })
})

describe('acceptInvitation', () => {
  it('gives a new assistant only the clinic of the invitation', async () => {
    await acceptInvitation(invitation({ role: 'assistant', clinic_id: 'centro', clinic_ids: ['centro'] }), 'ana')
    expect(await canOpen('centro')).toBe(true)
    expect(await canOpen('norte')).toBe(false)
    expect(fakeConvex.rows('workspace_users')[0]).toMatchObject({ role: 'editor', allowed_clinics: ['centro'], is_active: true })
    expect(fakeConvex.rows('clinic_users')[0]).toMatchObject({ role: 'assistant', is_active: true })
    expect(fakeConvex.rows('invitations')[0].accepted_at).toBeTruthy()
  })

  it('never opens a clinic of another workspace', async () => {
    expect(await acceptInvitation(invitation({ role: 'admin', clinic_ids: ['ajena'] }), 'ana')).toBe(false)
    await acceptInvitation(invitation({ role: 'admin', clinic_ids: ['ajena', 'norte'] }), 'ana')
    expect(await canOpen('ajena')).toBe(false)
    expect(await canOpen('norte')).toBe(true)
  })

  it('does not give back what a former member had', async () => {
    seedMember([], ['centro', 'norte'])
    await removeFromWorkspace(row('workspace_users', 'wu'))
    await acceptInvitation(invitation({ role: 'viewer', clinic_id: 'norte', clinic_ids: ['norte'] }), 'ana')
    expect(await canOpen('centro')).toBe(false)
    expect(await canOpen('norte')).toBe(true)
    expect(row('workspace_users', 'wu')).toMatchObject({ role: 'viewer', allowed_clinics: ['norte'] })
    expect(row('clinic_users', 'cu-norte')).toMatchObject({ role: 'viewer' })
  })

  it('adds clinics to who is already in the team, and never lowers the owner', async () => {
    seedMember(['centro'], ['centro'])
    await acceptInvitation(invitation({ role: 'doctor', clinic_id: 'norte', clinic_ids: ['norte'] }), 'ana')
    expect(row('workspace_users', 'wu')).toMatchObject({ role: 'editor', allowed_clinics: ['centro', 'norte'] })

    fakeConvex.seed('workspace_users', [
      { id: 'wu', workspace_id: 'ws', user_id: 'ana', role: 'owner', is_active: true, allowed_clinics: [] },
    ])
    await acceptInvitation(invitation({ role: 'viewer', clinic_ids: [] }), 'ana')
    expect(row('workspace_users', 'wu')).toMatchObject({ role: 'owner', allowed_clinics: [] })
  })
})
