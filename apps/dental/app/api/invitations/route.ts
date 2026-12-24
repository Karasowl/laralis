import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUserProfilesByIds } from '@/lib/auth-user-profiles'
import { deleteConvexDocumentByLegacyId, getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { createInvitation, emailSchema, invitationStatus, permissionMapSchema } from '@/lib/security/invitations'
import { readWorkspaceRows, teamActor, teamError } from '@/lib/security/team'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const CLINIC_ONLY_ROLES = ['doctor', 'assistant', 'receptionist']

const createInvitationSchema = z.object({
  email: emailSchema,
  role: z.enum(['admin', 'editor', 'viewer', 'doctor', 'assistant', 'receptionist']),
  scope: z.enum(['workspace', 'clinic']).optional(),
  clinic_ids: z.array(z.string().uuid()).optional(),
  custom_permissions: permissionMapSchema.nullable().optional(),
  custom_role_id: z.string().uuid().nullable().optional(),
  message: z.string().max(500).optional(),
})

function failure(scope: string, error: unknown) {
  console.error(`[invitations] ${scope}:`, error)
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
}

/** GET /api/invitations?status=pending|accepted|rejected|expired|all - Newest first. */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const actor = await teamActor('team.view', { workspaceId: searchParams.get('workspaceId') })
    if ('error' in actor) return actor.error

    const wanted = searchParams.get('status')
    const rows = (await readWorkspaceRows('invitations', actor.workspaceId))
      .map((row) => ({ row, status: invitationStatus(row) }))
      .filter(({ status }) => !wanted || wanted === 'all' || wanted === status)
      .sort((left, right) => String(right.row.created_at ?? '').localeCompare(String(left.row.created_at ?? '')))
    const inviters = await getAuthUserProfilesByIds(rows.map(({ row }) => String(row.invited_by ?? '')))

    const invitations = rows.map(({ row, status }) => {
      // The link is a secret of who created it.
      const visible: Record<string, unknown> = { ...row, status, inviter: inviters.get(String(row.invited_by)) ?? null }
      delete visible.token
      return visible
    })
    return NextResponse.json({ invitations, workspaceId: actor.workspaceId })
  } catch (error) {
    return failure('list', error)
  }
}

/** POST /api/invitations - Invites somebody to the workspace or to one of its clinics. */
export async function POST(request: NextRequest) {
  try {
    const actor = await teamActor('team.invite')
    if ('error' in actor) return actor.error

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(createInvitationSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { email, role, scope, message, clinic_ids, custom_permissions, custom_role_id } = parsed.data

    return await createInvitation(actor, {
      email: String(email),
      role,
      scope: scope ?? (CLINIC_ONLY_ROLES.includes(role) ? 'clinic' : 'workspace'),
      clinicIds: clinic_ids,
      permissions: custom_permissions,
      customRoleId: custom_role_id,
      message,
    })
  } catch (error) {
    return failure('create', error)
  }
}

/** DELETE /api/invitations?id=xxx - Cancels it, so its link stops working. */
export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing invitation ID' }, { status: 400 })

    const actor = await teamActor('team.invite')
    if ('error' in actor) return actor.error

    const invitation = (await getConvexDocumentByLegacyId('invitations', id)) as Record<string, unknown> | null
    if (!invitation) return teamError(404, 'INVITATION_NOT_FOUND', 'Invitation not found')
    if (invitation.workspace_id !== actor.workspaceId) {
      return teamError(403, 'ACCESS_DENIED', 'Invitation not in this workspace')
    }
    if (invitation.accepted_at) return teamError(400, 'ALREADY_ACCEPTED', 'Cannot cancel an accepted invitation')

    await deleteConvexDocumentByLegacyId('invitations', id)
    return NextResponse.json({ success: true, message: 'Invitation cancelled' })
  } catch (error) {
    return failure('cancel', error)
  }
}
