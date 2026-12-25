import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({}))
/** The central rule, over the rows of the test. */
vi.mock('@/lib/permissions', () => ({
  userHasPermission: async (userId: string, clinicId: string, permission: string) => {
    const { rules } = await (await import('./role-rules')).readRules('ws')
    const isTheirs = (row: Record<string, unknown>) => row.user_id === userId && row.is_active === true
    const workspace = fakeConvex.rows('workspace_users').find(isTheirs)
    const allowed = (workspace?.allowed_clinics ?? []) as string[]
    if (!workspace || !fakeConvex.rows('clinics').some((clinic) => clinic.id === clinicId)) return false
    if (allowed.length > 0 && !allowed.includes(clinicId)) return false
    const clinic = fakeConvex.rows('clinic_users').find((row) => isTheirs(row) && row.clinic_id === clinicId)
    return rules.can({ workspace, clinic }, permission)
  },
}))

import { checkCustomRole, checkGrant, holdsEverywhere, type Grant } from './grants'
import { cannotGive, isInvitationBacked, permissionMapSchema } from './invitations'
import type { TeamActor } from './team'

const ROLES = {
  'workspace/admin': { yes: ['team.invite', 'patients.view', 'patients.delete', 'expenses.view', 'settings.edit', 'supplies.edit'], no: ['lara.use_query_mode', 'team.edit_roles'] },
  'workspace/editor': { yes: ['patients.view'], no: ['patients.delete', 'expenses.view', 'settings.edit'] },
  'workspace/viewer': { yes: ['patients.view'], no: ['patients.delete', 'expenses.view'] },
  'clinic/doctor': { yes: ['patients.view', 'patients.delete', 'lara.use_query_mode'], no: ['expenses.view', 'supplies.edit', 'settings.edit', 'team.invite'] },
  'clinic/assistant': { yes: ['patients.view', 'supplies.edit'], no: ['patients.delete', 'expenses.view'] },
  'clinic/viewer': { yes: [], no: ['patients.delete'] },
}
const grants = Object.entries(ROLES).flatMap(([key, { yes, no }]) => {
  const [scope, role] = key.split('/')
  return [...yes, ...no].map((permission) => {
    const [resource, action] = permission.split('.')
    return { id: `${key}/${permission}`, scope, role, resource, action, allowed: (yes as string[]).includes(permission) }
  })
})

type Values = Record<string, unknown>
const member = (user_id: string, values: Values = {}) =>
  ({ id: `m-${user_id}`, workspace_id: 'ws', user_id, role: 'admin', is_active: true, allowed_clinics: [], ...values })
const inClinic = (clinic_id: string, user_id: string, values: Values = {}) =>
  ({ id: `${clinic_id}-${user_id}`, clinic_id, user_id, role: 'doctor', is_active: true, ...values })
const customRole = (id: string, values: Values) => ({ id, workspace_id: 'ws', scope: 'clinic', is_active: true, permissions: {}, ...values })
const seed = (table: string, ...rows: Array<Values & { id: string }>) => fakeConvex.seed(table, rows)

/** Who asks, with their membership as it is stored now. */
function actorOf(userId = 'admin', permission = 'team.invite'): TeamActor {
  const membership = fakeConvex.rows('workspace_users').find((row) => row.user_id === userId) as TeamActor['membership']
  return { userId, clinicId: 'centro', workspaceId: 'ws', membership, permission: permission as never, isSuperUser: membership.role === 'owner' }
}
const answer = async (result: Awaited<ReturnType<typeof checkGrant>>) => ('error' in result ? result.error.json() : result)
const give = async (grant: Partial<Grant>, userId = 'admin') =>
  answer(await checkGrant(actorOf(userId), { scope: 'clinic', role: 'assistant', ...grant }))
const change = async (userId: string, grant: Partial<Grant>, by = 'admin') => {
  const target = fakeConvex.rows('workspace_users').find((row) => row.user_id === userId) as Grant['member']
  return answer(await checkGrant(actorOf(by, 'team.edit_roles'), { scope: 'workspace', member: target, ...grant }))
}
const CENTRO = { clinicIds: ['centro'] }
const beyond = (...permissions: string[]) => ({ code: 'CANNOT_GRANT', permissions })

beforeEach(() => {
  fakeConvex.reset()
  seed('role_permissions', ...grants)
  seed('workspaces', { id: 'ws', owner_id: 'owner' }, { id: 'other', owner_id: 'stranger' })
  seed('clinics', { id: 'centro', workspace_id: 'ws', name: 'Centro' }, { id: 'norte', workspace_id: 'ws', name: 'Norte' }, { id: 'ajena', workspace_id: 'other', name: 'Ajena' })
  seed('workspace_users', member('owner', { role: 'owner' }), member('admin'))
})

describe('the clinics that somebody gives', () => {
  it('are never one that they cannot open', async () => {
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'] }))
    expect(await give({ clinicIds: ['ajena'] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await give({ clinicIds: ['norte'] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await give({ clinicIds: ['ajena'] }, 'owner')).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await give(CENTRO)).toEqual(CENTRO)
  })

  it('are only theirs when they ask for "all", also with an old row in another one', async () => {
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'] }))
    seed('clinic_users', inClinic('norte', 'admin', { role: 'admin' }))
    expect(await give({ clinicIds: [] })).toEqual(CENTRO)
    expect(await give({ clinicIds: [] }, 'owner')).toEqual({ clinicIds: [] })
    // With none open, "all" does not become every clinic
    seed('clinics', { id: 'centro', workspace_id: 'ws', is_active: false })
    expect(await give({ scope: 'workspace', role: 'viewer', clinicIds: [] })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    seed('clinics', { id: 'norte', workspace_id: 'ws', is_active: false })
    seed('workspace_users', member('owner', { role: 'owner', allowed_clinics: ['centro'] }))
    expect(await give({ clinicIds: [] }, 'owner')).toEqual({ clinicIds: [] })
  })

  it('are the ones where they have the permission that they are using', async () => {
    seed('workspace_users', member('helper', { role: 'editor' }))
    seed('clinic_users', inClinic('centro', 'helper', { role: 'assistant', custom_permissions: { 'team.invite': true, 'expenses.view': true } }))
    expect(await give(CENTRO, 'helper')).toEqual(CENTRO)
    expect(await give({ clinicIds: ['norte'] }, 'helper')).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await give({ clinicIds: [] }, 'helper')).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await holdsEverywhere(actorOf('helper'), ['centro', 'deleted'])).toBe(true)
    expect(await holdsEverywhere(actorOf('helper'), [])).toBe(false)
    expect(await holdsEverywhere(actorOf('helper'), ['deleted'])).toBe(false)
    expect(await holdsEverywhere(actorOf('owner'), ['deleted'])).toBe(true)
  })
})

describe('the permissions that somebody gives', () => {
  it('are never one that was taken away from them, written out or inside a role', async () => {
    seed('workspace_users', member('admin', { custom_permissions: { 'patients.delete': false, 'settings.edit': false } }))
    expect(await give({ scope: 'workspace', role: 'admin' })).toMatchObject(beyond('patients.delete', 'settings.edit'))
    expect(await give({ role: 'doctor' })).toMatchObject(beyond('patients.delete'))
    expect(await give({ permissions: { 'settings.edit': true } })).toMatchObject(beyond('settings.edit'))
    expect(await give({ role: 'doctor', permissions: { 'patients.delete': false } })).toEqual({ clinicIds: [] })
    expect(await give({ role: 'assistant' })).toEqual({ clinicIds: [] })
  })

  it('include what comes with the job, even if administrators never had it', async () => {
    expect(await give({ role: 'doctor' })).toEqual({ clinicIds: [] })
    expect(await give({ scope: 'workspace', role: 'admin' })).toEqual({ clinicIds: [] })
    expect(await give({ permissions: { 'lara.use_query_mode': true } })).toMatchObject(beyond('lara.use_query_mode'))
  })

  it('do not shrink because an administrator also works as a doctor', async () => {
    seed('clinic_users', inClinic('centro', 'admin'))
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'], custom_permissions: { 'team.invite': true } }))
    for (const role of ['assistant', 'doctor', 'viewer']) expect(await give({ role })).toEqual(CENTRO)
    expect(await give({ scope: 'workspace', role: 'admin' })).toEqual(CENTRO)
  })

  it('shrink with a custom role in the clinic, also by what its base role cannot do', async () => {
    seed('custom_role_templates', customRole('junior', { base_role: 'assistant' }))
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'], custom_permissions: { 'team.invite': true } }))
    seed('clinic_users', inClinic('centro', 'admin', { custom_role_id: 'junior' }))
    expect(await give({ scope: 'workspace', role: 'admin' })).toMatchObject(beyond('expenses.view', 'patients.delete'))
    expect(await give({ role: 'assistant' })).toEqual(CENTRO)
  })

  it('count both halves of the other person', async () => {
    seed('custom_role_templates', customRole('limited', { scope: 'workspace', base_role: 'admin', permissions: { 'settings.edit': false, 'team.edit_roles': true } }))
    seed('workspace_users', member('admin', { custom_role_id: 'limited' }), member('mate', { custom_role_id: 'limited' }))
    seed('clinic_users', inClinic('centro', 'mate', { role: 'admin' }))
    const inCentro = { scope: 'clinic' as const, ...CENTRO }
    expect(await change('mate', { ...inCentro, permissions: { 'settings.edit': true } })).toMatchObject(beyond('settings.edit'))
    // Taking a prohibition away also gives
    seed('workspace_users', member('admin', { custom_permissions: { 'patients.delete': false, 'team.edit_roles': true } }))
    seed('workspace_users', member('dra', { role: 'editor', custom_permissions: { 'patients.delete': false } }))
    seed('clinic_users', inClinic('centro', 'dra'))
    expect(await change('dra', { permissions: null })).toMatchObject(beyond('patients.delete'))
    expect(await change('dra', { permissions: { 'patients.delete': false, 'patients.view': false } })).not.toHaveProperty('code')
  })

  it('count what somebody brings along to a new clinic', async () => {
    seed('workspace_users', member('admin', { custom_permissions: { 'team.edit_roles': true } }))
    seed('workspace_users', member('ghost', { role: 'viewer', allowed_clinics: ['deleted'], custom_permissions: { 'team.remove': true } }))
    // Without a clinic there is nothing to compare with
    expect(await change('ghost', { permissions: { 'export_import.import': true } })).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    expect(await change('ghost', { scope: 'clinic', role: 'viewer', ...CENTRO })).toMatchObject(beyond('team.remove'))
    expect(await change('ghost', { clinicIds: ['centro'] })).toMatchObject(beyond('team.remove'))
    expect(await change('ghost', { scope: 'clinic', role: 'viewer', ...CENTRO }, 'owner')).toEqual(CENTRO)
  })

  it('are only the ones that exist, by the name that the app uses', () => {
    expect(permissionMapSchema.safeParse({ 'settings.edit': true }).success).toBe(true)
    expect(permissionMapSchema.safeParse({ settings_u2e_edit: true }).success).toBe(false)
  })
})

describe('the roles that somebody gives', () => {
  beforeEach(() => {
    seed(
      'custom_role_templates',
      customRole('ok', { base_role: 'assistant' }),
      customRole('boss', { base_role: 'admin' }),
      customRole('off', { is_active: false }),
      customRole('foreign', { workspace_id: 'other' })
    )
  })

  it('exist in the workspace, for the same scope, and are in use', async () => {
    for (const customRoleId of ['foreign', 'off', 'missing']) {
      expect(await give({ customRoleId }, 'owner')).toMatchObject({ code: 'CUSTOM_ROLE_NOT_FOUND' })
    }
    expect(await give({ customRoleId: 'ok', scope: 'workspace' }, 'owner')).toMatchObject({ code: 'CUSTOM_ROLE_NOT_FOUND' })
    expect(await give({ customRoleId: 'ok' })).toEqual({ clinicIds: [] })
  })

  it('are of administrator only when they are one', async () => {
    seed('workspace_users', member('helper', { role: 'editor', custom_permissions: { 'team.invite': true } }))
    expect(await give({ role: 'admin' }, 'helper')).toMatchObject({ code: 'CANNOT_GRANT' })
    expect(await give({ customRoleId: 'boss' }, 'helper')).toMatchObject({ code: 'CANNOT_GRANT' })
    expect(await give({ customRoleId: 'boss' })).toEqual({ clinicIds: [] })
  })
})

describe('a custom role', () => {
  const check = async (role: Values, stored?: Values, by = 'admin') =>
    (await checkCustomRole(actorOf(by, 'team.edit_roles'), role as never, stored as never))?.json() ?? 'ok'

  beforeEach(() => seed('workspace_users', member('admin', { custom_permissions: { 'team.edit_roles': true, 'settings.edit': false } })))

  it('cannot include what its author does not have', async () => {
    expect(await check(customRole('new', { base_role: 'assistant' }))).toBe('ok')
    expect(await check(customRole('new', { permissions: { 'settings.edit': true } }))).toMatchObject(beyond('settings.edit'))
    expect(await check(customRole('new', { scope: 'workspace', base_role: 'admin' }))).toMatchObject(beyond('settings.edit'))
    expect(await check(customRole('new', { permissions: { 'settings.edit': true } }), undefined, 'owner')).toBe('ok')
  })

  it('does not give anything back to whoever has it, also its author', async () => {
    const mine = customRole('mine', { permissions: { 'patients.delete': false } })
    seed('custom_role_templates', mine)
    seed('workspace_users', member('admin', { custom_permissions: { 'team.edit_roles': true } }))
    seed('clinic_users', inClinic('centro', 'admin', { custom_role_id: 'mine' }))
    expect(await check({ ...mine, permissions: {} }, mine)).toMatchObject(beyond('patients.delete'))
    expect(await check({ ...mine, permissions: { 'patients.delete': false, 'patients.view': false } }, mine)).toBe('ok')
  })

  it('counts who was invited with it and has not accepted yet', async () => {
    const waiting = customRole('waiting', { base_role: 'assistant' })
    seed('custom_role_templates', waiting)
    seed('workspace_users', member('helper', { role: 'editor' }))
    seed('clinic_users', inClinic('centro', 'helper', { role: 'assistant', custom_permissions: { 'team.edit_roles': true, 'expenses.view': true } }))
    const change = { ...waiting, permissions: { 'expenses.view': true } }
    expect(await check(change, waiting, 'helper')).toBe('ok')
    seed('invitations', { id: 'i', workspace_id: 'ws', email: 'x', role: 'assistant', clinic_id: 'norte', clinic_ids: ['norte'], custom_role_id: 'waiting', expires_at: '2999-01-01' })
    expect(await check(change, waiting, 'helper')).toMatchObject({ code: 'OTHER_CLINICS' })
  })

  it('is not changed by somebody who does not manage every clinic where it is used', async () => {
    const shared = customRole('shared', { base_role: 'assistant' })
    seed('custom_role_templates', shared)
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'], custom_permissions: { 'team.edit_roles': true } }), member('luz', { role: 'editor' }))
    seed('clinic_users', inClinic('norte', 'luz', { custom_role_id: 'shared' }))
    expect(await check({ ...shared, permissions: { 'patients.view': false } }, shared)).toMatchObject({ code: 'OTHER_CLINICS' })
  })
})

describe('an invitation when it is accepted', () => {
  const invitation = (values: Values = {}) =>
    ({ id: 'i', workspace_id: 'ws', invited_by: 'admin', role: 'admin', clinic_id: null, clinic_ids: ['centro'], ...values }) as never

  it('is worth what its author can still give', async () => {
    expect(await isInvitationBacked(invitation())).toBe(true)
    // One of its clinics was deleted since
    expect(await isInvitationBacked(invitation({ clinic_ids: ['centro', 'deleted'] }))).toBe(true)
    expect(await isInvitationBacked(invitation({ clinic_ids: [] }))).toBe(true)
    expect(await isInvitationBacked(invitation({ invited_by: 'owner' }))).toBe(true)
  })

  it('is only renewed by somebody who can give all of it', async () => {
    const old = invitation({ invited_by: 'owner', clinic_ids: [] })
    expect(await cannotGive(actorOf(), old)).toBeNull()
    seed('workspace_users', member('admin', { allowed_clinics: ['centro'] }))
    expect(await (await cannotGive(actorOf(), old))?.json()).toMatchObject({ code: 'CLINIC_NOT_ALLOWED' })
    seed('workspace_users', member('admin', { custom_permissions: { 'settings.edit': false } }))
    expect(await (await cannotGive(actorOf(), old))?.json()).toMatchObject(beyond('settings.edit'))
    expect(await cannotGive(actorOf('owner'), old)).toBeNull()
  })

  it('is worth nothing when its author left, lost what it gives, or was limited to some clinics', async () => {
    seed('workspace_users', member('admin', { custom_permissions: { 'settings.edit': false } }))
    expect(await isInvitationBacked(invitation())).toBe(false)
    seed('workspace_users', member('admin', { allowed_clinics: ['norte'] }))
    expect(await isInvitationBacked(invitation())).toBe(false)
    expect(await isInvitationBacked(invitation({ clinic_ids: [] }))).toBe(false)
    seed('workspace_users', member('admin', { is_active: false }))
    expect(await isInvitationBacked(invitation())).toBe(false)
    expect(await isInvitationBacked(invitation({ invited_by: null }))).toBe(false)
  })
})
