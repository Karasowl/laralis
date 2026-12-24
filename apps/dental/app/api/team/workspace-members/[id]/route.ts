import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { checkGrant, holdsEverywhere } from '@/lib/security/grants'
import { permissionMapSchema } from '@/lib/security/invitations'
import { managementError, teamActor, teamError, type TeamActor } from '@/lib/security/team'
import { removeFromWorkspace, updateWorkspaceMember } from '@/lib/security/team-members'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

const updateMemberSchema = z.object({
  role: z.enum(['admin', 'editor', 'viewer']).optional(),
  allowed_clinics: z.array(z.string().uuid()).optional(),
  custom_permissions: permissionMapSchema.nullable().optional(),
  custom_role_id: z.string().uuid().nullable().optional(),
}).refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' })

/** The member, if the person asking may change them. */
async function manageableMember(
  memberId: string,
  permission: Permission
): Promise<{ actor: TeamActor; member: StoredRow } | { error: NextResponse }> {
  const actor = await teamActor(permission)
  if ('error' in actor) return actor

  const document = (await getConvexDocumentByLegacyId('workspace_users', memberId)) as Record<string, unknown> | null
  if (!document) return { error: teamError(404, 'MEMBER_NOT_FOUND', 'Member not found') }
  const member = toStoredRow(document)
  if (member.workspace_id !== actor.workspaceId) {
    return { error: teamError(403, 'ACCESS_DENIED', 'Member not in this workspace') }
  }
  const error = managementError(actor, { userId: member.user_id, workspaceRole: member.role })
  if (error) return { error }
  // These changes reach every clinic where the person works.
  if (!(await holdsEverywhere(actor, (member.allowed_clinics ?? []) as string[]))) {
    return { error: teamError(403, 'OTHER_CLINICS', 'The member also works in clinics that you do not manage') }
  }
  return { actor, member }
}

/** PUT /api/team/workspace-members/[id] - Changes the role, permissions or clinics of a member. */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const found = await manageableMember(params.id, 'team.edit_roles')
    if ('error' in found) return found.error
    const { actor, member } = found
    if (member.is_active !== true) return teamError(404, 'MEMBER_NOT_FOUND', 'Member not found')

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(updateMemberSchema, body.data)
    if ('error' in parsed) return parsed.error
    const patch = parsed.data

    const grant = await checkGrant(actor, {
      scope: 'workspace',
      role: patch.role,
      permissions: patch.custom_permissions,
      customRoleId: patch.custom_role_id,
      clinicIds: patch.allowed_clinics,
      member,
    })
    if ('error' in grant) return grant.error

    const changes = patch.allowed_clinics ? { ...patch, allowed_clinics: grant.clinicIds } : patch
    await updateWorkspaceMember(member, changes)
    return NextResponse.json({ success: true, member: { ...member, ...changes } })
  } catch (error) {
    console.error('[workspace-members] update:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** DELETE /api/team/workspace-members/[id] - Takes away the access to every clinic of the workspace. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const found = await manageableMember(params.id, 'team.remove')
    if ('error' in found) return found.error

    await removeFromWorkspace(found.member)
    return NextResponse.json({ success: true, message: 'Member removed from workspace' })
  } catch (error) {
    console.error('[workspace-members] remove:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
