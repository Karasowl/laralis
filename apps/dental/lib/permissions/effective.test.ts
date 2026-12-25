import { describe, expect, it } from 'vitest'
import { hasPermission, type AccessSnapshot } from '@/convex/lib/accessRules'
import { describePermissions } from './effective'
import { getAllPermissions } from './types'

const access = (member: object, clinicMember?: object): AccessSnapshot => ({
  userId: 'u1',
  email: null,
  userMetadata: {},
  workspaces: [{ id: 'w1', owner_id: 'somebody' }],
  workspaceUsers: [{ workspace_id: 'w1', is_active: true, role: 'editor', ...member }],
  workspaceMembers: [],
  clinicUsers: clinicMember ? [{ clinic_id: 'a', is_active: true, role: 'assistant', ...clinicMember }] : [],
  clinics: [{ id: 'a', workspace_id: 'w1' }],
  roleGrants: [
    { role: 'editor', scope: 'workspace', allowed: ['patients.view', 'patients.create'], denied: [] },
    { role: 'assistant', scope: 'clinic', allowed: ['patients.view', 'patients.create'], denied: ['patients.delete'] },
  ],
  customRoles: [],
})

describe('describePermissions', () => {
  it('shows a permission given by hand to a person although their clinic role denies it', () => {
    // Before, the screen hid the delete button that the server accepted.
    const result = describePermissions(access({ custom_permissions: { patients_u2e_delete: true } }, {}), 'a')
    expect(result.permissions['patients.delete']).toBe(true)
  })

  it('hides a permission taken from a person although their clinic role grants it', () => {
    // Before, the screen showed a button that always ended in a 403.
    const result = describePermissions(access({ custom_permissions: { patients_u2e_create: false } }, {}), 'a')
    expect(result.permissions['patients.create']).toBe(false)
  })

  it('answers for every permission exactly what the API would', () => {
    for (const snapshot of [access({}, {}), access({ role: 'owner' }), access({ role: 'super_admin' }), access({ is_active: false })]) {
      const { permissions } = describePermissions(snapshot, 'a')
      expect(Object.keys(permissions)).toHaveLength(getAllPermissions().length)
      for (const permission of getAllPermissions()) {
        expect(permissions[permission], permission).toBe(hasPermission(snapshot, 'a', permission))
      }
    }
  })

  it('reports the roles of the person in that clinic', () => {
    expect(describePermissions(access({}, {}), 'a')).toMatchObject({
      workspaceRole: 'editor', clinicRole: 'assistant', clinicId: 'a', workspaceId: 'w1',
    })
    expect(describePermissions(access({}, { is_active: false }), 'a').clinicRole).toBeNull()
  })
})
