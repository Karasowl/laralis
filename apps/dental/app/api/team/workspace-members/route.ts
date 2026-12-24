import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUserProfilesByIds } from '@/lib/auth-user-profiles'
import type { WorkspaceMember, WorkspaceRole } from '@/lib/permissions'
import { createInvitation, emailSchema, permissionMapSchema } from '@/lib/security/invitations'
import { readWorkspaceRows, teamActor } from '@/lib/security/team'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(['admin', 'editor', 'viewer']),
  allowed_clinics: z.array(z.string().uuid()).optional(),
  custom_permissions: permissionMapSchema.nullable().optional(),
  custom_role_id: z.string().uuid().nullable().optional(),
  message: z.string().max(500).optional(),
})

/** GET /api/team/workspace-members - Who is in the team of the workspace. */
export async function GET(request: NextRequest) {
  try {
    const actor = await teamActor('team.view', { workspaceId: request.nextUrl.searchParams.get('workspaceId') })
    if ('error' in actor) return actor.error

    const rows = (await readWorkspaceRows('workspace_users', actor.workspaceId))
      .filter((row) => row.is_active === true)
      .sort((left, right) => String(left.joined_at ?? '').localeCompare(String(right.joined_at ?? '')))
    const profiles = await getAuthUserProfilesByIds(rows.map((row) => String(row.user_id)))

    const members = rows.map((row): WorkspaceMember => {
      const profile = profiles.get(String(row.user_id))
      return {
        id: row.id,
        user_id: String(row.user_id),
        workspace_id: actor.workspaceId,
        role: row.role as WorkspaceRole,
        custom_permissions: (row.custom_permissions ?? null) as WorkspaceMember['custom_permissions'],
        custom_role_id: (row.custom_role_id ?? null) as string | null,
        allowed_clinics: (row.allowed_clinics ?? []) as string[],
        is_active: true,
        joined_at: String(row.joined_at ?? ''),
        email: profile?.email ?? '',
        full_name: profile?.full_name ?? null,
        avatar_url: profile?.avatar_url ?? null,
      }
    })
    return NextResponse.json({ members, workspaceId: actor.workspaceId })
  } catch (error) {
    console.error('[workspace-members] list:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/team/workspace-members - Invites somebody to the workspace. */
export async function POST(request: NextRequest) {
  try {
    const actor = await teamActor('team.invite')
    if ('error' in actor) return actor.error

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(inviteSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { email, role, allowed_clinics, custom_permissions, custom_role_id, message } = parsed.data

    return await createInvitation(actor, {
      email: String(email),
      role,
      scope: 'workspace',
      clinicIds: allowed_clinics,
      permissions: custom_permissions,
      customRoleId: custom_role_id,
      message,
    })
  } catch (error) {
    console.error('[workspace-members] invite:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
