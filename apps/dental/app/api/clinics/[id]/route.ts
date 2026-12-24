import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByWorkspace,
  listConvexTable,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { toStoredRow, withoutCredentials, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'
import { deleteClinicTree } from '@/lib/workspace-lifecycle'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Row = Record<string, unknown>
type Params = { params: { id: string } }

const updateClinicSchema = z.object({
  name: z.string().trim().min(1).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  currency: z.string().min(2).max(10).optional(),
  locale: z.string().min(2).optional(),
  is_active: z.boolean().optional(),
  auto_complete_appointments: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided',
})

/** The clinic if the person may change it. */
async function editableClinic(clinicId: string): Promise<{ clinic: StoredRow; userId: string } | { error: NextResponse }> {
  const { user } = await getCurrentUser(cookies())
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }

  const document = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Row | null
  if (!document) return { error: NextResponse.json({ error: 'Clinic not found' }, { status: 404 }) }

  const forbidden = await forbiddenIfMissingPermission(user.id, clinicId, 'settings.edit')
  return forbidden ? { error: forbidden } : { clinic: toStoredRow(document), userId: user.id }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const access = await editableClinic(params.id)
    if ('error' in access) return access.error

    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error
    const parsed = validateSchema(updateClinicSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error
    const body = parsed.data

    const patch: Row = { updated_at: new Date().toISOString() }
    if (body.name !== undefined) patch.name = body.name
    if (body.address !== undefined) patch.address = body.address || null
    if (body.phone !== undefined) patch.phone = body.phone || null
    if (body.email !== undefined) patch.email = body.email || null
    if (body.currency !== undefined) patch.currency = body.currency
    if (body.locale !== undefined) patch.locale = body.locale
    if (body.is_active !== undefined) patch.is_active = body.is_active
    if (body.auto_complete_appointments !== undefined) patch.auto_complete_appointments = body.auto_complete_appointments

    await patchConvexDocumentByLegacyId('clinics', params.id, patch)
    return NextResponse.json({ data: withoutCredentials({ ...access.clinic, ...patch }) })
  } catch (error) {
    console.error('PUT /api/clinics/[id] error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** Every person needs somewhere to work, so the last clinic of an owner cannot go. */
async function isLastClinic(clinic: StoredRow, userId: string) {
  const siblings = (await listConvexDocumentsByWorkspace('clinics', String(clinic.workspace_id))) as Row[]
  if (siblings.length > 1) return false

  const workspaces = (await listConvexTable('workspaces')) as Row[]
  const others = workspaces.filter((workspace) => workspace.owner_id === userId && workspace.id !== clinic.workspace_id)
  const counts = await Promise.all(
    others.map(async (workspace) => (await listConvexDocumentsByWorkspace('clinics', String(workspace.id))).length)
  )
  return !counts.some((count) => count > 0)
}

/** Whoever owns the workspace. The others may edit its clinics, not delete them. */
async function isOwner(clinic: StoredRow, userId: string) {
  const workspace = (await getConvexDocumentByLegacyId('workspaces', String(clinic.workspace_id))) as Row | null
  return workspace?.owner_id === userId
}

/** Deletes the clinic with all its data and backups. If something fails, nothing is deleted. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const access = await editableClinic(params.id)
    if ('error' in access) return access.error
    if (!(await isOwner(access.clinic, access.userId))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (await isLastClinic(access.clinic, access.userId)) {
      return NextResponse.json(
        {
          error: 'Cannot delete the last clinic. Create another clinic in a different workspace first.',
          code: 'LAST_CLINIC',
        },
        { status: 400 }
      )
    }

    await deleteClinicTree(params.id)

    const response = NextResponse.json({ success: true })
    if (cookies().get('clinicId')?.value === params.id) {
      response.cookies.set('clinicId', '', { path: '/', maxAge: 0 })
    }
    return response
  } catch (error) {
    console.error('DELETE /api/clinics/[id] error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
