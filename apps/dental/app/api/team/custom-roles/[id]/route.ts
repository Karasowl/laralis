import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { deleteConvexDocumentByLegacyId, getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { countRoleUses, customRoleFields, isNameTaken, isValidBaseRole, roleSlug } from '@/lib/security/custom-roles'
import { checkGrant, readWorkspaceRows, teamActor, teamError, type Grant, type TeamActor } from '@/lib/security/team'
import { applyAllOrNothing, toStoredRow, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

const updateSchema = z.object(customRoleFields).partial().refine((data) => Object.keys(data).length > 0, {
  message: 'No fields to update',
})

async function editableRole(roleId: string): Promise<{ actor: TeamActor; role: StoredRow } | { error: NextResponse }> {
  const actor = await teamActor('team.edit_roles')
  if ('error' in actor) return actor
  const document = (await getConvexDocumentByLegacyId('custom_role_templates', roleId)) as Record<string, unknown> | null
  if (!document) return { error: teamError(404, 'CUSTOM_ROLE_NOT_FOUND', 'Role not found') }
  if (document.workspace_id !== actor.workspaceId) return { error: teamError(403, 'ACCESS_DENIED', 'Access denied') }
  return { actor, role: toStoredRow(document) }
}

/** PUT /api/team/custom-roles/[id] - The change reaches everybody who has the role. */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const found = await editableRole(params.id)
    if ('error' in found) return found.error
    const { actor, role } = found

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(updateSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { name, permissions, ...rest } = parsed.data

    if (!isValidBaseRole(rest.base_role, role.scope)) return teamError(400, 'INVALID_ROLE', 'Invalid base role')
    if (name && isNameTaken(await readWorkspaceRows('custom_role_templates', actor.workspaceId), name, role.id)) {
      return teamError(409, 'ROLE_NAME_TAKEN', 'A role with this name already exists')
    }
    const grant = await checkGrant(actor, {
      scope: role.scope as Grant['scope'],
      role: rest.base_role,
      permissions,
      current: { id: role.id, role: role.base_role, custom_permissions: role.permissions },
    })
    if ('error' in grant) return grant.error

    // The permissions are replaced as a whole: a merge would keep the ones that were taken away.
    const updated = {
      ...role,
      ...rest,
      ...(name ? { name, slug: roleSlug(name) } : {}),
      ...(permissions !== undefined ? { permissions: permissions ?? {} } : {}),
      updated_at: new Date().toISOString(),
    }
    await applyAllOrNothing([{ op: 'put', table: 'custom_role_templates', row: updated }], () => role)
    return NextResponse.json({ role: updated })
  } catch (error) {
    console.error('[custom-roles] update:', error)
    return NextResponse.json({ error: 'Failed to update role' }, { status: 500 })
  }
}

/** DELETE /api/team/custom-roles/[id] - Only when nobody is using it. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const found = await editableRole(params.id)
    if ('error' in found) return found.error

    const uses = await countRoleUses(params.id, found.actor.workspaceId)
    if (uses > 0) return teamError(409, 'ROLE_IN_USE', 'The role is in use', { uses })
    await deleteConvexDocumentByLegacyId('custom_role_templates', params.id)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[custom-roles] delete:', error)
    return NextResponse.json({ error: 'Failed to delete role' }, { status: 500 })
  }
}
