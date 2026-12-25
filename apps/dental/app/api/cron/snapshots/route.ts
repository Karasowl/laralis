/**
 * GET /api/cron/snapshots - Daily backup of every active clinic, and cleanup of the ones
 * older than 30 days and of the backup files without their row. Runs from vercel.json every day at 3:00 UTC.
 */
import { NextRequest, NextResponse } from 'next/server'
import { requireCronAuth } from '@/lib/cron-auth'
import { getConvexDocumentByLegacyId, listConvexTable } from '@/lib/convex/server'
import { createBackup, deleteExpiredBackups, deleteLooseBackupFiles, toStoredRow } from '@/lib/snapshots'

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

    // After every backup of today: deleting may run out of time, and what is left goes the next day.
    // A clinic without its backup of today keeps the old ones.
    const saved = results.filter((result) => result.success)
    let cleanedUp = 0
    let cleanupFailed = 0
    for (const { clinicId } of saved) {
      try {
        cleanedUp += await deleteExpiredBackups(clinicId)
      } catch (error) {
        cleanupFailed += 1
        console.error(`[cron/snapshots] Old backups of clinic ${clinicId} not deleted:`, error)
      }
    }

    const failed = results.length - saved.length
    let looseFiles = 0
    // A night that went wrong is no night to decide which files are loose.
    if (failed === 0 && cleanupFailed === 0) {
      try {
        looseFiles = await deleteLooseBackupFiles()
      } catch (error) {
        cleanupFailed += 1
        console.error('[cron/snapshots] Loose backup files not deleted:', error)
      }
    }

    return NextResponse.json({
      success: failed === 0 && cleanupFailed === 0,
      created: saved.length,
      failed,
      cleanedUp,
      cleanupFailed,
      looseFiles,
      results,
    })
  } catch (error) {
    console.error('[cron/snapshots] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
