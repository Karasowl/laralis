/**
 * GET /api/cron/snapshots - Daily backup of every active clinic. Runs from vercel.json every
 * day at 3:00 UTC.
 *
 * It does not delete the ones older than 30 days. No version before did it either, so the first
 * run would delete months of them at once, and the owner decides that first
 * (TASK-20261225-old-backups). deleteExpiredBackups is ready for that day.
 */
import { NextRequest, NextResponse } from 'next/server'
import { requireCronAuth } from '@/lib/cron-auth'
import { getConvexDocumentByLegacyId, listConvexTable } from '@/lib/convex/server'
import { createBackup, toStoredRow } from '@/lib/snapshots'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Row = Record<string, unknown>

async function ownerOf(workspaceId: unknown) {
  const workspace = (await getConvexDocumentByLegacyId('workspaces', String(workspaceId))) as Row | null
  const userId = String(workspace?.owner_id ?? 'system')
  const account = (await getConvexDocumentByLegacyId('supabase_auth_users', userId)) as Row | null
  return { userId, userEmail: String(account?.email ?? '') }
}

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    const clinics = ((await listConvexTable('clinics')) as Row[]).map(toStoredRow).filter((clinic) => clinic.is_active !== false)
    const results = []

    // One by one: a clinic that fails must not leave the others without their backup.
    for (const clinic of clinics) {
      try {
        const { snapshotId, stats } = await createBackup(clinic.id, { type: 'scheduled', ...(await ownerOf(clinic.workspace_id)) })
        results.push({ clinicId: clinic.id, success: true, snapshotId, totalRecords: stats.totalRecords })
      } catch (error) {
        console.error(`[cron/snapshots] Clinic ${clinic.id} failed:`, error)
        results.push({ clinicId: clinic.id, success: false, error: error instanceof Error ? error.message : 'Unknown error' })
      }
    }

    const failed = results.filter((result) => !result.success).length
    return NextResponse.json({ success: failed === 0, created: results.length - failed, failed, results })
  } catch (error) {
    console.error('[cron/snapshots] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
