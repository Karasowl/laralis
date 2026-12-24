import { NextResponse } from 'next/server'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { clinicActor } from '@/lib/security/clinic-actor'
import { SnapshotError, toStoredRow, type StoredRow } from '@/lib/snapshots'

type Row = Record<string, unknown>

interface BackupActor {
  clinicId: string
  userId: string
  userEmail: string
}

async function ownsClinic(userId: string, clinicId: string) {
  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Row | null
  const workspace = clinic?.workspace_id
    ? ((await getConvexDocumentByLegacyId('workspaces', String(clinic.workspace_id))) as Row | null)
    : null
  return workspace?.owner_id === userId
}

/**
 * Who is asking and for which clinic. Creating, deleting and restoring backups is only for
 * the owner of the workspace.
 */
export async function backupAccess(
  permission: Permission,
  options: { requestedClinicId?: string | null; ownerOnly?: boolean } = {}
): Promise<(BackupActor & { isOwner: boolean }) | { error: NextResponse }> {
  const actor = await clinicActor(permission, options.requestedClinicId)
  if ('error' in actor) return actor
  const { clinicId, userId } = actor

  const isOwner = await ownsClinic(userId, clinicId)
  if (options.ownerOnly && !isOwner) {
    return {
      error: NextResponse.json({ error: 'Only clinic owners can manage snapshots', code: 'OWNER_ONLY' }, { status: 403 }),
    }
  }

  const account = (await getConvexDocumentByLegacyId('supabase_auth_users', userId)) as Row | null
  return { clinicId, userId, userEmail: String(account?.email ?? ''), isOwner }
}

/** The backup if it belongs to the clinic. */
export async function findBackup(
  snapshotId: string,
  clinicId: string
): Promise<{ snapshot: StoredRow } | { error: NextResponse }> {
  const document = (await getConvexDocumentByLegacyId('clinic_snapshots', snapshotId)) as Row | null
  if (!document || document.clinic_id !== clinicId) {
    return { error: NextResponse.json({ error: 'Snapshot not found' }, { status: 404 }) }
  }
  return { snapshot: toStoredRow(document) }
}

/** What the screen shows of a backup. */
export function describeBackup(snapshot: StoredRow) {
  const recordCounts = (snapshot.record_counts ?? {}) as Record<string, number>
  return {
    id: snapshot.id,
    clinicId: snapshot.clinic_id,
    createdAt: snapshot.created_at,
    createdBy: snapshot.created_by ?? null,
    type: snapshot.type,
    status: snapshot.status,
    checksum: snapshot.checksum,
    compressedSizeBytes: snapshot.compressed_size_bytes ?? null,
    uncompressedSizeBytes: snapshot.uncompressed_size_bytes ?? null,
    recordCounts,
    schemaVersion: snapshot.schema_version,
    tableManifest:
      snapshot.table_manifest ??
      Object.entries(recordCounts).map(([name, recordCount]) => ({ name, category: 'direct', recordCount })),
  }
}

export function backupFailure(scope: string, error: unknown) {
  console.error(`[snapshots] ${scope}:`, error)
  return NextResponse.json(
    { success: false, error: 'Snapshot operation failed', code: error instanceof SnapshotError ? error.code : 'FAILED' },
    { status: 500 }
  )
}
