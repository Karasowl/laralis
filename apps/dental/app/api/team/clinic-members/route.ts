import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUserProfilesByIds } from '@/lib/auth-user-profiles'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import type { ClinicMember, ClinicRole, WorkspaceRole } from '@/lib/permissions'
import { permissionMapSchema } from '@/lib/security/invitations'
import { checkGrant, managementError, readWorkspaceRows, teamActor, teamError } from '@/lib/security/team'
import { addToClinic } from '@/lib/security/team-members'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const addMemberSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(['admin', 'doctor', 'assistant', 'receptionist', 'viewer']),
  custom_permissions: permissionMapSchema.nullable().optional(),
  custom_role_id: z.string().uuid().nullable().optional(),
  can_access_all_patients: z.boolean().optional(),
  assigned_chair: z.string().max(50).optional(),
})

async function readActiveMembers(clinicId: string): Promise<StoredRow[]> {
  const rows = (await listConvexDocumentsByClinic('clinic_users', clinicId)) as Array<Record<string, unknown>>
  return rows
    .map(toStoredRow)
    .filter((row) => row.is_active === true)
    .sort((left, right) => String(left.joined_at ?? '').localeCompare(String(right.joined_at ?? '')))
}

/** GET /api/team/clinic-members?clinicId=xxx - Who has a role in the clinic. */
export async function GET(request: NextRequest) {
  try {
    const actor = await teamActor('team.view', { clinicId: request.nextUrl.searchParams.get('clinicId') })
    if ('error' in actor) return actor.error

    const [rows, workspaceMembers] = await Promise.all([
      readActiveMembers(actor.clinicId),
      readWorkspaceRows('workspace_users', actor.workspaceId),
    ])
    const profiles = await getAuthUserProfilesByIds(rows.map((row) => String(row.user_id)))

    const members = rows.map((row): ClinicMember => {
      const profile = profiles.get(String(row.user_id))
      const inWorkspace = workspaceMembers.find((member) => member.user_id === row.user_id && member.is_active === true)
      return {
        id: row.id,
        user_id: String(row.user_id),
        clinic_id: actor.clinicId,
        role: row.role as ClinicRole,
        workspace_role: (inWorkspace?.role ?? null) as WorkspaceRole | null,
        custom_permissions: (row.custom_permissions ?? null) as ClinicMember['custom_permissions'],
        custom_role_id: (row.custom_role_id ?? null) as string | null,
        is_active: true,
        joined_at: String(row.joined_at ?? ''),
        can_access_all_patients: row.can_access_all_patients === true,
        assigned_chair: (row.assigned_chair ?? null) as string | null,
        schedule: (row.schedule ?? null) as Record<string, unknown> | null,
        email: profile?.email ?? '',
        full_name: profile?.full_name ?? null,
        avatar_url: profile?.avatar_url ?? null,
      }
    })
    return NextResponse.json({ members, clinicId: actor.clinicId })
  } catch (error) {
    console.error('[clinic-members] list:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/team/clinic-members?clinicId=xxx - Gives a role in the clinic to somebody of the workspace. */
export async function POST(request: NextRequest) {
  try {
    const actor = await teamActor('team.edit_roles', { clinicId: request.nextUrl.searchParams.get('clinicId') })
    if ('error' in actor) return actor.error

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(addMemberSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { user_id: userId, ...access } = parsed.data

    const member = (await readWorkspaceRows('workspace_users', actor.workspaceId)).find(
      (row) => row.user_id === userId && row.is_active === true
    )
    if (!member) return teamError(400, 'NOT_IN_WORKSPACE', 'User is not a member of this workspace')
    if ((await readActiveMembers(actor.clinicId)).some((row) => row.user_id === userId)) {
      return teamError(400, 'ALREADY_IN_CLINIC', 'User is already a member of this clinic')
    }
    const error = actor.isSuperUser ? null : managementError(actor, { userId, workspaceRole: member.role })
    if (error) return error
    const allowed = (member.allowed_clinics ?? []) as string[]
    const alreadyEnters = allowed.length === 0 || allowed.includes(actor.clinicId)
    const grant = await checkGrant(actor, {
      scope: 'clinic',
      role: access.role,
      permissions: access.custom_permissions,
      customRoleId: access.custom_role_id,
      clinicIds: [actor.clinicId],
      workspaceRole: member.role,
      // Until now they could do here what their place in the workspace lets them.
      current: alreadyEnters ? { id: member.id, role: null, custom_permissions: member.custom_permissions } : undefined,
    })
    if ('error' in grant) return grant.error

    const stored = await addToClinic(member, actor.clinicId, {
      ...access,
      can_access_all_patients: access.can_access_all_patients ?? false,
    })
    return NextResponse.json({ success: true, member: stored })
  } catch (error) {
    console.error('[clinic-members] add:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
