import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { seedClinicDefaultsInConvex } from '@/lib/convex/clinic-seed'
import { listConvexDocumentsByWorkspace } from '@/lib/convex/server'
import { listVisibleClinics } from '@/lib/security/visible-clinics'
import { applyAllOrNothing, toStoredRow, type RowOperation, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'
import { forbiddenIfMissingWorkspacePermission, userCanAccessWorkspace } from '@/lib/workspace-access'

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

const createClinicSchema = z.object({
  name: z.string().trim().min(1),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  currency: z.string().min(2).max(10).optional(),
  locale: z.string().min(2).optional(),
})

const PRIVILEGED_WORKSPACE_ROLES = new Set(['owner', 'admin', 'super_admin'])

/** A list of allowed clinics with one more, or null when it is empty, which means all of them. */
function withClinic(current: unknown, clinicId: string) {
  if (!Array.isArray(current) || current.length === 0) return null
  return current.includes(clinicId) ? current : [...current, clinicId]
}

async function readMembers(table: 'workspace_users' | 'workspace_members', workspaceId: string) {
  const documents = (await listConvexDocumentsByWorkspace(table, workspaceId)) as Array<Record<string, unknown>>
  return documents
    .map(toStoredRow)
    .filter((member) => member.is_active === true && PRIVILEGED_WORKSPACE_ROLES.has(String(member.role)))
}

/** Creates the clinic and gives it to who manages the workspace. Everything is stored or nothing is. */
async function createClinic(workspaceId: string, input: z.infer<typeof createClinicSchema>) {
  const now = new Date().toISOString()
  const clinic = {
    id: crypto.randomUUID(),
    workspace_id: workspaceId,
    name: input.name,
    address: input.address || null,
    phone: input.phone || null,
    email: input.email || null,
    currency: input.currency || 'MXN',
    locale: input.locale || 'es-MX',
    is_active: true,
    created_at: now,
    updated_at: now,
  }
  const [users, legacyMembers] = await Promise.all([
    readMembers('workspace_users', workspaceId),
    readMembers('workspace_members', workspaceId),
  ])

  const operations: RowOperation[] = [{ op: 'put', table: 'clinics', row: clinic }]
  const grant = (table: string, member: StoredRow, columns: string[]) => {
    const changes = Object.fromEntries(
      columns.map((column) => [column, withClinic(member[column], clinic.id)] as const).filter(([, ids]) => ids)
    )
    if (Object.keys(changes).length > 0) operations.push({ op: 'put', table, row: { ...member, ...changes } })
  }
  for (const member of users) {
    grant('workspace_users', member, ['allowed_clinics'])
    operations.push({
      op: 'put',
      table: 'clinic_users',
      row: {
        id: crypto.randomUUID(),
        clinic_id: clinic.id,
        user_id: member.user_id,
        role: 'admin',
        custom_permissions: {},
        custom_role_id: null,
        is_active: true,
        joined_at: now,
        can_access_all_patients: true,
        assigned_chair: null,
        schedule: {},
      },
    })
  }
  for (const member of legacyMembers) grant('workspace_members', member, ['allowed_clinics', 'clinic_ids'])

  const before = new Map([...users, ...legacyMembers].map((member) => [member.id, member]))
  await applyAllOrNothing(operations, (_table, id) => before.get(id))
  await seedClinicDefaultsInConvex(clinic.id)
  return clinic
}

/** GET /api/workspaces/[id]/clinics - Clinics of the workspace that the person can open. */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    if (!(await userCanAccessWorkspace(user.id, params.id))) {
      return NextResponse.json({ error: 'Workspace not found or unauthorized' }, { status: 404 })
    }
    return NextResponse.json({ data: await listVisibleClinics(user.id, [params.id]) })
  } catch (error) {
    console.error('GET /api/workspaces/[id]/clinics error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/workspaces/[id]/clinics - Creates a clinic in the workspace. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // Answers 404 when the workspace is not theirs and 403 when they may not change it.
    const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, params.id, 'settings.edit')
    if (forbidden) return forbidden

    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error
    const parsed = validateSchema(createClinicSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error

    return NextResponse.json({ data: await createClinic(params.id, parsed.data) })
  } catch (error) {
    console.error('POST /api/workspaces/[id]/clinics error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
