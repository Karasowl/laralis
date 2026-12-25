/**
 * Backups of a clinic on Convex: create, restore and expire.
 *
 * A backup is complete or it is not saved, and a restore is complete or changes nothing.
 */
import { createHash } from 'crypto'
import { gzip, ungzip } from 'pako'
import {
  deleteConvexDocumentByLegacyId,
  deleteConvexStorageObject,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  uploadConvexStorageObject,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { CHILD_TABLES, readClinicRows, rowFinder, toStoredRow, type ClinicRows, type StoredRow } from './clinic-rows'
import { BACKUP_FORMAT, BACKUP_TABLES, clinicSettings, planRestore, restoredClinic } from './restore-plan'
import { applyAllOrNothing } from './row-batch'
import {
  DEFAULT_STORAGE_CONFIG,
  SnapshotError,
  type ClinicSnapshot,
  type ExportOptions,
  type ExportResult,
  type RestoreOptions,
  type RestoreResult,
  type TableManifestEntry,
} from './types'

const { bucketName, retentionDays } = DEFAULT_STORAGE_CONFIG
const DAY_MS = 24 * 60 * 60 * 1000
const APP_VERSION = '1.0.0'
const SCHEMA_VERSION = 69

type Actor = Pick<ExportOptions, 'userId' | 'userEmail'>

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
export const backupPath = (clinicId: string, snapshotId: string) => `${clinicId}/snapshots/${snapshotId}.json.gz`
const BACKUP_FILE = /^[^/]+\/snapshots\/([^/]+)\.json\.gz$/

async function readClinic(clinicId: string): Promise<StoredRow> {
  const clinic = await getConvexDocumentByLegacyId('clinics', clinicId)
  if (!clinic) throw new SnapshotError('Clinic not found', 'EXPORT_FAILED')
  return toStoredRow(clinic)
}

function manifestOf(rows: ClinicRows): TableManifestEntry[] {
  return Object.entries(rows).map(([name, list]) => {
    const parent = CHILD_TABLES.find((child) => child.table === name)?.parents[0]
    return {
      name,
      category: parent ? 'indirect' : 'direct',
      ...(parent ? { parentTable: parent.table, parentColumn: parent.column } : {}),
      recordCount: list.length,
      checksum: sha256(JSON.stringify(list)),
      columns: Array.from(new Set(list.flatMap((row) => Object.keys(row)))).sort(),
    }
  })
}

export async function createBackup(clinicId: string, options: ExportOptions): Promise<ExportResult> {
  const startedAt = Date.now()
  const [clinic, data] = await Promise.all([readClinic(clinicId), readClinicRows(clinicId, BACKUP_TABLES)])
  const settings = clinicSettings(clinic)
  const tables = manifestOf(data)
  const createdAt = new Date(startedAt)
  const snapshotId = crypto.randomUUID()
  const recordsByTable = Object.fromEntries(tables.map((table) => [table.name, table.recordCount]))
  const content = JSON.stringify({ data, clinic: settings })

  const snapshot: ClinicSnapshot = {
    metadata: {
      id: snapshotId,
      format: BACKUP_FORMAT,
      clinicId,
      clinicName: String(clinic.name ?? ''),
      workspaceId: String(clinic.workspace_id ?? ''),
      createdAt: createdAt.toISOString(),
      createdBy: { userId: options.userId, email: options.userEmail },
      type: options.type,
      schemaVersion: SCHEMA_VERSION,
      appVersion: APP_VERSION,
      checksums: {
        bundle: sha256(content),
        perTable: Object.fromEntries(tables.map((table) => [table.name, table.checksum])),
      },
      stats: {
        totalRecords: tables.reduce((sum, table) => sum + table.recordCount, 0),
        recordsByTable,
        compressedSizeBytes: 0,
        uncompressedSizeBytes: Buffer.byteLength(content),
        exportDurationMs: 0,
      },
    },
    manifest: { tables, foreignKeyOrder: [...BACKUP_TABLES], discoveredAt: createdAt.toISOString(), discoveryMethod: 'dynamic' },
    data,
    clinic: settings,
  }
  const file = gzip(JSON.stringify(snapshot), { level: 9 })
  const { metadata } = snapshot
  metadata.stats.compressedSizeBytes = file.length

  const storagePath = backupPath(clinicId, snapshotId)
  await uploadConvexStorageObject({
    bucket: bucketName,
    path: storagePath,
    data: file,
    contentType: 'application/gzip',
    source: 'snapshot-upload',
  })
  try {
    await upsertConvexDocumentByLegacyId('clinic_snapshots', snapshotId, {
      id: snapshotId,
      clinic_id: clinicId,
      created_by: options.userId,
      created_at: metadata.createdAt,
      type: options.type,
      status: 'completed',
      storage_path: storagePath,
      checksum: metadata.checksums.bundle,
      compressed_size_bytes: file.length,
      uncompressed_size_bytes: metadata.stats.uncompressedSizeBytes,
      record_counts: recordsByTable,
      table_manifest: tables.map(({ name, category, recordCount }) => ({ name, category, recordCount })),
      schema_version: SCHEMA_VERSION,
      app_version: APP_VERSION,
      retention_days: retentionDays,
      expires_at: new Date(startedAt + retentionDays * DAY_MS).toISOString(),
      metadata: { clinicName: metadata.clinicName, workspaceId: metadata.workspaceId },
    })
  } catch (error) {
    // Without its row nobody could find the file again.
    await deleteConvexStorageObject(bucketName, storagePath).catch(() => null)
    throw error
  }

  metadata.stats.exportDurationMs = Date.now() - startedAt
  return { snapshotId, storagePath, stats: metadata.stats }
}

/** Opens a backup file and checks that it is whole and belongs to this clinic. */
export function openBackup(file: Uint8Array, clinicId: string): ClinicSnapshot {
  let snapshot: ClinicSnapshot
  try {
    snapshot = JSON.parse(new TextDecoder().decode(ungzip(file)))
  } catch (error) {
    throw new SnapshotError('The backup file is damaged', 'INVALID_SNAPSHOT', error)
  }

  const { metadata, data } = snapshot
  if (!metadata?.checksums?.bundle || typeof data !== 'object' || data === null) {
    throw new SnapshotError('The backup file is damaged', 'INVALID_SNAPSHOT')
  }
  const content =
    (metadata.format ?? 1) >= 2
      ? JSON.stringify({ data, clinic: snapshot.clinic })
      : // Format 1 only hashed the table names, so this is all that can be checked.
        JSON.stringify(data, Object.keys(data).sort())
  if (sha256(content) !== metadata.checksums.bundle) {
    throw new SnapshotError('Snapshot checksum mismatch', 'CHECKSUM_MISMATCH')
  }
  if (metadata.clinicId !== clinicId) {
    throw new SnapshotError('The backup belongs to another clinic', 'INVALID_SNAPSHOT')
  }
  return snapshot
}

/** The address of the bookings may be of another clinic now, and two pages cannot have the same one. */
async function isAddressTaken(clinic: StoredRow, slug: unknown): Promise<boolean> {
  if (!slug || slug === clinic.slug) return false
  const clinics = (await listConvexTable('clinics', 10_000)) as Array<Record<string, unknown>>
  return clinics.some((other) => other.slug === slug && String(other.id ?? other.legacyId) !== clinic.id)
}

export async function restoreBackup(
  clinicId: string,
  file: Uint8Array,
  options: RestoreOptions,
  actor: Actor
): Promise<RestoreResult> {
  const startedAt = Date.now()
  const snapshot = openBackup(file, clinicId)
  const format = snapshot.metadata.format ?? 1
  const wanted = options.tables?.length ? new Set(options.tables) : null
  // The money that left the treatments is there
  if (wanted?.has('treatments')) wanted.add('patient_credits')
  const data = Object.fromEntries(
    Object.entries(snapshot.data).filter(([table]) => !wanted || wanted.has(table))
  ) as Record<string, StoredRow[]>

  const [clinic, current] = await Promise.all([readClinic(clinicId), readClinicRows(clinicId, BACKUP_TABLES)])
  const plan = planRestore({
    clinicId,
    data,
    current,
    format,
    mode: options.mode,
    now: new Date(startedAt).toISOString(),
  })
  const savedClinic = options.mode === 'replace' && !wanted ? snapshot.clinic : undefined
  const addressTaken = await isAddressTaken(clinic, savedClinic?.slug)
  const nextClinic = savedClinic
    ? restoredClinic(clinic, addressTaken ? { ...savedClinic, slug: clinic.slug } : savedClinic)
    : null
  const warnings = [
    // Backups of format 1 never saved the supplies of each service.
    ...(format < 2 ? ['RECIPES_NOT_IN_BACKUP'] : []),
    ...(format < 2 && plan.kept.length > 0 ? ['OLD_BACKUP_INCOMPLETE'] : []),
    ...(addressTaken ? ['ADDRESS_IN_USE'] : []),
  ]
  const result = (preRestoreSnapshotId?: string): RestoreResult => ({
    success: true,
    preRestoreSnapshotId,
    restoredRecords: plan.restored,
    removedRecords: plan.removed,
    skippedRecords: {},
    errors: [],
    ...(warnings.length > 0 ? { warnings } : {}),
    durationMs: Date.now() - startedAt,
  })
  if (options.dryRun) return result()

  const safetyCopy = options.createBackupFirst
    ? await createBackup(clinicId, { type: 'pre-restore', ...actor })
    : undefined

  await applyAllOrNothing(
    [...plan.operations, ...(nextClinic ? [{ op: 'put' as const, table: 'clinics', row: nextClinic }] : [])],
    rowFinder({ ...current, clinics: [clinic] })
  )
  return result(safetyCopy?.snapshotId)
}

/**
 * Deletes a backup and its file. The file goes first: if this stops halfway, the row is still there
 * to finish the job. A file without its row, with the data of the patients, would never be found again.
 */
export async function deleteBackup(snapshot: StoredRow) {
  const clinicId = String(snapshot.clinic_id)
  await deleteConvexStorageObject(bucketName, backupPath(clinicId, snapshot.id))
  await deleteConvexDocumentByLegacyId('clinic_snapshots', snapshot.id)
}

/**
 * Deletes the backups past their 30 days. Returns how many. The ones that a person made by hand
 * stay until somebody deletes them on the screen.
 */
export async function deleteExpiredBackups(clinicId: string, now = Date.now()): Promise<number> {
  const snapshots = (await listConvexDocumentsByClinic('clinic_snapshots', clinicId)) as Array<Record<string, unknown>>
  const expired = snapshots.map(toStoredRow).filter((snapshot) => {
    const createdAt = Date.parse(String(snapshot.created_at))
    return snapshot.type !== 'manual' && Number.isFinite(createdAt) && now - createdAt > retentionDays * DAY_MS
  })
  // The Convex client sends the writes one by one, so there is nothing to win by asking for several at once.
  for (const snapshot of expired) await deleteBackup(snapshot)
  return expired.length
}

/**
 * Deletes the backup files that lost their row. No screen shows them and nobody can restore them, but
 * they hold the data of the patients. Returns how many. They wait 30 days too: a backup saves its file
 * before its row, so a file from today without one may be a backup in progress.
 */
export async function deleteLooseBackupFiles(now = Date.now()): Promise<number> {
  const files = (await listConvexTable('storage_objects')) as Array<Record<string, unknown>>
  let deleted = 0
  for (const file of files) {
    const path = String(file.path)
    const snapshotId = path.match(BACKUP_FILE)?.[1]
    const savedAt = Date.parse(String(file.convex_created_at))
    const isOld = Number.isFinite(savedAt) && now - savedAt > retentionDays * DAY_MS
    if (file.bucket !== bucketName || !snapshotId || !isOld) continue
    // Asked one by one and not compared with a list: a list cut short would make good files look loose.
    if (await getConvexDocumentByLegacyId('clinic_snapshots', snapshotId)) continue
    await deleteConvexStorageObject(bucketName, path)
    deleted += 1
  }
  return deleted
}
