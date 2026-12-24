import { NextRequest, NextResponse } from 'next/server'
import { listConvexTable, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { requireCronAuth } from '@/lib/cron-auth'
import { toStoredRow } from '@/lib/snapshots'
import {
  WORKSPACE_DRAFT_EXPIRY_DAYS,
  WORKSPACE_EXPIRED_PURGE_DAYS,
  addDays,
  countWorkspaceCriticalRows,
  daysAgo,
  deleteWorkspaceTree,
} from '@/lib/workspace-lifecycle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Row = Record<string, unknown>
type WorkspaceRow = {
  id: string
  name?: string | null
  status?: string | null
  onboarding_completed?: boolean | null
  setup_last_seen_at?: string | null
  updated_at?: string | null
  created_at?: string | null
  delete_after?: string | null
}

type CleanupResult = {
  expired: Array<{ id: string; name: string | null; delete_after: string }>
  archived: Array<{ id: string; name: string | null; patients: number; treatments: number }>
  deleted: Array<{ id: string; name: string | null }>
  skipped: Array<{ id: string; name: string | null; reason: string }>
}

function getTimestamp(row: WorkspaceRow) {
  const raw = row.setup_last_seen_at || row.updated_at || row.created_at
  const date = raw ? new Date(raw) : new Date(0)
  return Number.isNaN(date.getTime()) ? new Date(0) : date
}

/**
 * GET /api/cron/cleanup-draft-workspaces - Setups that nobody finished. After 14 days without
 * activity they expire, and 30 days later they are deleted, or archived if they already have
 * patients or treatments.
 */
export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  const dryRun = request.nextUrl.searchParams.get('dryRun') === 'true'
  const now = new Date()
  const updatedAt = now.toISOString()
  const draftCutoff = daysAgo(WORKSPACE_DRAFT_EXPIRY_DAYS)
  const deleteAfter = addDays(now, WORKSPACE_EXPIRED_PURGE_DAYS).toISOString()
  const results: CleanupResult = { expired: [], archived: [], deleted: [], skipped: [] }

  async function cleanUp(workspace: WorkspaceRow) {
    const { id } = workspace
    const name = workspace.name ?? null

    if (workspace.status === 'draft') {
      if (getTimestamp(workspace) >= draftCutoff) return
      if (!dryRun) {
        await patchConvexDocumentByLegacyId('workspaces', id, {
          status: 'expired',
          delete_after: deleteAfter,
          updated_at: updatedAt,
        })
      }
      results.expired.push({ id, name, delete_after: deleteAfter })
      return
    }

    if (!workspace.delete_after || new Date(workspace.delete_after) > now) return
    const { hasCriticalData, patients, treatments } = await countWorkspaceCriticalRows(id)
    if (hasCriticalData) {
      if (!dryRun) {
        await patchConvexDocumentByLegacyId('workspaces', id, {
          status: 'archived',
          archived_at: updatedAt,
          delete_after: null,
          updated_at: updatedAt,
        })
      }
      results.archived.push({ id, name, patients, treatments })
      return
    }
    if (!dryRun) await deleteWorkspaceTree(id)
    results.deleted.push({ id, name })
  }

  try {
    const workspaces = ((await listConvexTable('workspaces')) as Row[]).map(toStoredRow) as WorkspaceRow[]
    const unfinished = workspaces.filter(
      (row) => row.onboarding_completed === false && (row.status === 'draft' || row.status === 'expired')
    )
    // One by one: a workspace that fails must not stop the others.
    for (const workspace of unfinished) {
      try {
        await cleanUp(workspace)
      } catch (error) {
        console.error(`[cron/cleanup-draft-workspaces] ${workspace.id} failed:`, error)
        results.skipped.push({
          id: workspace.id,
          name: workspace.name ?? null,
          reason: error instanceof Error ? error.message : 'Unknown error',
        })
      }
    }

    return NextResponse.json({
      success: results.skipped.length === 0,
      dryRun,
      policy: {
        draftExpiresAfterDays: WORKSPACE_DRAFT_EXPIRY_DAYS,
        expiredPurgesAfterDays: WORKSPACE_EXPIRED_PURGE_DAYS,
      },
      results,
    })
  } catch (error) {
    console.error('[cron/cleanup-draft-workspaces] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error', results }, { status: 500 })
  }
}
