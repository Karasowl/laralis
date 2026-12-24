import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { forbiddenIfMissingPermission, type Permission } from '@/lib/permissions'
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
  const requestedClinicId = options.requestedClinicId ?? null
  const context = await resolveClinicContext({ requestedClinicId, cookieStore: cookies() })
  if ('error' in context) {
    return { error: NextResponse.json({ error: context.error.message }, { status: context.error.status }) }
  }

  const { clinicId, userId } = context
  // resolveClinicContext falls back to another clinic of the person when this one is not theirs.
  if (requestedClinicId && requestedClinicId !== clinicId) {
    return { error: NextResponse.json({ error: 'Clinic access denied' }, { status: 403 }) }
  }
  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission)
  if (forbidden) return { error: forbidden }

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
