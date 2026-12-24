/**
 * POST /api/snapshots/[snapshotId]/restore - Go back to a backup. Only the owner
 *
 * Saves a safety copy first, so the restore can be undone. If anything fails, the data
 * stays as it was.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { downloadConvexStorageObject, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { backupPath, DEFAULT_STORAGE_CONFIG, restoreBackup } from '@/lib/snapshots'
import { readJson, validateSchema } from '@/lib/validation'
import { backupAccess, backupFailure, findBackup } from '../../access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const restoreRequestSchema = z.object({
  mode: z.enum(['replace', 'merge']).optional(),
  createBackupFirst: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  dryRun: z.boolean().optional(),
})

export async function POST(request: NextRequest, { params }: { params: { snapshotId: string } }) {
  try {
    const access = await backupAccess('export_import.import', {
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      ownerOnly: true,
    })
    if ('error' in access) return access.error
    const { clinicId, userId, userEmail } = access
    const found = await findBackup(params.snapshotId, clinicId)
    if ('error' in found) return found.error

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(restoreRequestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const options = { mode: 'replace' as const, createBackupFirst: true, ...parsed.data }

    const file = await downloadConvexStorageObject(
      DEFAULT_STORAGE_CONFIG.bucketName,
      backupPath(clinicId, found.snapshot.id)
    )
    if (!file) {
      return NextResponse.json(
        { success: false, error: 'Snapshot file not found in storage', code: 'FILE_MISSING' },
        { status: 404 }
      )
    }

    const result = await restoreBackup(clinicId, file, options, { userId, userEmail })
    if (!options.dryRun) await logRestore(clinicId, userId, found.snapshot.id, result)
    return NextResponse.json(result)
  } catch (error) {
    return backupFailure('restore', error)
  }
}

async function logRestore(clinicId: string, userId: string, snapshotId: string, details: object) {
  const id = crypto.randomUUID()
  await upsertConvexDocumentByLegacyId('action_logs', id, {
    id,
    clinic_id: clinicId,
    user_id: userId,
    action_type: 'snapshot_restore',
    entity_type: 'clinic_snapshot',
    entity_id: snapshotId,
    details,
    created_at: new Date().toISOString(),
  }).catch((error) => console.warn('[snapshots] Restore not logged', error))
}
