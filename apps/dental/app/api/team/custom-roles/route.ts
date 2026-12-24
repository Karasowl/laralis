import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { customRoleFields, isNameTaken, isValidBaseRole, roleSlug } from '@/lib/security/custom-roles'
import { checkGrant, readWorkspaceRows, teamActor, teamError } from '@/lib/security/team'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const createSchema = z.object({
  name: customRoleFields.name,
  description: customRoleFields.description.optional(),
  scope: z.enum(['workspace', 'clinic']),
  base_role: customRoleFields.base_role.optional(),
  permissions: customRoleFields.permissions.optional(),
}).refine((role) => isValidBaseRole(role.base_role, role.scope), { message: 'Invalid base role', path: ['base_role'] })

/** GET /api/team/custom-roles?scope=workspace|clinic - Newest first. */
export async function GET(request: NextRequest) {
  try {
    const actor = await teamActor('team.view')
    if ('error' in actor) return actor.error

    const scope = request.nextUrl.searchParams.get('scope')
    const roles = (await readWorkspaceRows('custom_role_templates', actor.workspaceId))
      .filter((role) => (scope === 'workspace' || scope === 'clinic' ? role.scope === scope : true))
      .sort((left, right) => String(right.created_at ?? '').localeCompare(String(left.created_at ?? '')))
    return NextResponse.json({ roles })
  } catch (error) {
    console.error('[custom-roles] list:', error)
    return NextResponse.json({ error: 'Failed to fetch roles' }, { status: 500 })
  }
}

/** POST /api/team/custom-roles - Nobody can put in a role a permission they do not have. */
export async function POST(request: NextRequest) {
  try {
    const actor = await teamActor('team.edit_roles')
    if ('error' in actor) return actor.error

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(createSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { name, description, scope, base_role: baseRole, permissions } = parsed.data

    if (isNameTaken(await readWorkspaceRows('custom_role_templates', actor.workspaceId), name)) {
      return teamError(409, 'ROLE_NAME_TAKEN', 'A role with this name already exists')
    }
    const grant = await checkGrant(actor, { scope, role: baseRole, permissions })
    if ('error' in grant) return grant.error

    const now = new Date().toISOString()
    const role = {
      id: crypto.randomUUID(),
      workspace_id: actor.workspaceId,
      name,
      slug: roleSlug(name),
      description: description || null,
      scope,
      base_role: baseRole ?? null,
      permissions: permissions ?? {},
      is_active: true,
      created_at: now,
      updated_at: now,
    }
    await upsertConvexDocumentByLegacyId('custom_role_templates', role.id, role)
    return NextResponse.json({ role })
  } catch (error) {
    console.error('[custom-roles] create:', error)
    return NextResponse.json({ error: 'Failed to create role' }, { status: 500 })
  }
}
