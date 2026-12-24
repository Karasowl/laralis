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
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'
import { forbiddenIfMissingWorkspacePermission } from '@/lib/workspace-access'
import { deleteWorkspaceTree } from '@/lib/workspace-lifecycle'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Row = Record<string, unknown>
type Params = { params: { id: string } }

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  onboarding_completed: z.boolean().optional(),
  onboarding_step: z.number().int().nonnegative().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'No fields to update',
})

/** The workspace if the person owns it. Answers 404 to strangers and 403 to its members. */
async function ownedWorkspace(
  workspaceId: string
): Promise<{ workspace: StoredRow; userId: string } | { error: NextResponse }> {
  const { user } = await getCurrentUser(cookies())
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }

  const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, workspaceId, 'settings.edit')
  if (forbidden) return { error: forbidden }

  const workspace = toStoredRow((await getConvexDocumentByLegacyId('workspaces', workspaceId)) as Row)
  if (workspace.owner_id !== user.id) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { workspace, userId: user.id }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const access = await ownedWorkspace(params.id)
    if ('error' in access) return access.error

    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error
    const parsed = validateSchema(updateWorkspaceSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error
    const { name, description, onboarding_completed: completed, onboarding_step: step } = parsed.data

    const now = new Date().toISOString()
    const patch: Row = { updated_at: now }
    if (name !== undefined) patch.name = name
    if (description !== undefined) patch.description = description
    if (step !== undefined) patch.onboarding_step = step
    if (completed !== undefined) {
      patch.onboarding_completed = completed
      patch.status = completed ? 'active' : 'draft'
      if (completed) {
        patch.setup_completed_at = now
        patch.setup_last_seen_at = now
        patch.delete_after = null
        patch.archived_at = null
        patch.pending_deletion_at = null
      }
    }

    await patchConvexDocumentByLegacyId('workspaces', params.id, patch)
    return NextResponse.json({ ...access.workspace, ...patch })
  } catch (error) {
    console.error('PUT /api/workspaces/[id] error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** Deletes the workspace with all its clinics. If something fails, nothing is deleted. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const access = await ownedWorkspace(params.id)
    if ('error' in access) return access.error

    // Every person needs somewhere to work: another workspace of theirs must have a clinic.
    const others = ((await listConvexTable('workspaces')) as Row[]).filter(
      (workspace) => workspace.owner_id === access.userId && workspace.id !== params.id
    )
    const counts = await Promise.all(
      others.map(async (workspace) => (await listConvexDocumentsByWorkspace('clinics', String(workspace.id))).length)
    )
    if (!counts.some((count) => count > 0)) {
      return NextResponse.json(
        {
          error: 'Cannot delete the last workspace with clinics. Create another workspace with at least one clinic first.',
          code: 'LAST_WORKSPACE',
        },
        { status: 400 }
      )
    }

    await deleteWorkspaceTree(params.id)

    const response = NextResponse.json({ success: true })
    if (cookies().get('workspaceId')?.value === params.id) {
      response.cookies.set('workspaceId', '', { path: '/', maxAge: 0 })
      response.cookies.set('clinicId', '', { path: '/', maxAge: 0 })
    }
    return response
  } catch (error) {
    console.error('DELETE /api/workspaces/[id] error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
