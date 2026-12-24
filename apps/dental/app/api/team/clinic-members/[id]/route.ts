import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { checkGrant } from '@/lib/security/grants'
import { permissionMapSchema } from '@/lib/security/invitations'
import { managementError, readWorkspaceRows, teamActor, teamError, type TeamActor } from '@/lib/security/team'
import { removeFromClinic } from '@/lib/security/team-members'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

const updateMemberSchema = z.object({
  role: z.enum(['admin', 'doctor', 'assistant', 'receptionist', 'viewer']).optional(),
  custom_permissions: permissionMapSchema.nullable().optional(),
  custom_role_id: z.string().uuid().nullable().optional(),
  can_access_all_patients: z.boolean().optional(),
  assigned_chair: z.string().max(50).nullable().optional(),
  schedule: z.record(z.unknown()).nullable().optional(),
}).refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' })

const ACCESS_FIELDS = ['role', 'custom_permissions', 'custom_role_id', 'can_access_all_patients'] as const

async function findMember(
  request: NextRequest,
  memberId: string,
  permission: Permission
): Promise<{ actor: TeamActor; member: StoredRow; inWorkspace?: StoredRow } | { error: NextResponse }> {
  const actor = await teamActor(permission, { clinicId: request.nextUrl.searchParams.get('clinicId') })
  if ('error' in actor) return actor

  const document = (await getConvexDocumentByLegacyId('clinic_users', memberId)) as Record<string, unknown> | null
  if (!document) return { error: teamError(404, 'MEMBER_NOT_FOUND', 'Member not found') }
  const member = toStoredRow(document)
  if (member.clinic_id !== actor.clinicId) {
    return { error: teamError(403, 'ACCESS_DENIED', 'Member not in this clinic') }
  }
  const inWorkspace = (await readWorkspaceRows('workspace_users', actor.workspaceId)).find(
    (row) => row.user_id === member.user_id && row.is_active === true
  )
  return { actor, member, inWorkspace }
}

/** PUT /api/team/clinic-members/[id] - Changes what a member does in the clinic. */
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const found = await findMember(request, params.id, 'team.edit_roles')
    if ('error' in found) return found.error
    const { actor, member, inWorkspace } = found
    if (member.is_active !== true) return teamError(404, 'MEMBER_NOT_FOUND', 'Member not found')

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(updateMemberSchema, body.data)
    if ('error' in parsed) return parsed.error
    const patch = parsed.data

    // The chair and the schedule are not access, so anybody's can be changed, also one's own.
    if (ACCESS_FIELDS.some((field) => field in patch)) {
      const error = managementError(actor, { userId: member.user_id, workspaceRole: inWorkspace?.role })
      if (error) return error
      const grant = await checkGrant(actor, {
        scope: 'clinic',
        role: patch.role,
        permissions: patch.custom_permissions,
        customRoleId: patch.custom_role_id,
        clinicIds: [actor.clinicId],
        member: inWorkspace,
      })
      if ('error' in grant) return grant.error
    }

    const changes = { ...patch, updated_at: new Date().toISOString() }
    await patchConvexDocumentByLegacyId('clinic_users', member.id, changes)
    return NextResponse.json({ success: true, member: { ...member, ...changes } })
  } catch (error) {
    console.error('[clinic-members] update:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** DELETE /api/team/clinic-members/[id] - Takes away the access to the clinic. */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const found = await findMember(request, params.id, 'team.remove')
    if ('error' in found) return found.error
    const { actor, member, inWorkspace } = found
    const error = managementError(actor, { userId: member.user_id, workspaceRole: inWorkspace?.role })
    if (error) return error

    await removeFromClinic(member, actor.workspaceId)
    return NextResponse.json({ success: true, message: 'Member removed from clinic' })
  } catch (error) {
    console.error('[clinic-members] remove:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
