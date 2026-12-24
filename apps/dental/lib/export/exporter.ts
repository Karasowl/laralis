/**
 * Puts a whole workspace in one file. A failed read throws: a file that silently misses data
 * is worse than no file.
 */
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByWorkspace,
  listConvexTable,
} from '@/lib/convex/server'
import { userHasPermission } from '@/lib/permissions'
import { BACKUP_TABLES, readClinicRows, toStoredRow, withoutCredentials, type StoredRow } from '@/lib/snapshots'
import { BUNDLE_VERSION, bundleKey, checksumOf, countRows, mentionedIn, type ClinicBundle, type ExportBundle } from './bundle'

type Document = Record<string, unknown>

/** Rows without a clinic that belong to the system, such as the Meta Ads platform. */
export const SHARED_TABLES = ['categories', 'medications'] as const

export async function readSharedRows(): Promise<Record<(typeof SHARED_TABLES)[number], StoredRow[]>> {
  const [categories, medications] = await Promise.all(
    SHARED_TABLES.map(async (table) =>
      ((await listConvexTable(table, 10_000)) as Document[]).filter((row) => !row.clinic_id).map(toStoredRow)
    )
  )
  return { categories, medications }
}

// Who had access, for reference: importing the file gives access to nobody else.
const REFERENCE_TABLES = ['clinic_users', 'invitations']
const EXPORTED_TABLES = [...BACKUP_TABLES, ...REFERENCE_TABLES]
// Always empty: a device or a message waiting to be sent again mean nothing in another clinic.
const EMPTY_TABLES = ['push_subscriptions', 'notification_retry_queue']

async function readClinic(clinicId: string, shared: Record<string, StoredRow[]>): Promise<ClinicBundle> {
  const [document, rows] = await Promise.all([
    getConvexDocumentByLegacyId('clinics', clinicId) as Promise<Document | null>,
    readClinicRows(clinicId, EXPORTED_TABLES),
  ])
  if (!document) throw new Error('A clinic disappeared while it was being exported')
  for (const table of REFERENCE_TABLES) rows[table] = rows[table].map(withoutCredentials)

  // The names of the shared rows that this clinic uses travel with it.
  const mentioned = mentionedIn(rows)
  for (const table of SHARED_TABLES) {
    rows[table] = [...rows[table], ...shared[table].filter((row) => mentioned.has(row.id))]
  }

  const clinic: ClinicBundle = { clinic: withoutCredentials(toStoredRow(document)) }
  for (const table of [...EXPORTED_TABLES, ...EMPTY_TABLES]) clinic[bundleKey(table)] = rows[table] ?? []
  return { ...clinic, recordCounts: countRows([clinic]) }
}

export async function exportWorkspace(
  workspaceId: string,
  actor: { userId: string; userEmail: string }
): Promise<ExportBundle> {
  const byWorkspace = async (table: string) =>
    ((await listConvexDocumentsByWorkspace(table, workspaceId, 10_000)) as Document[]).map(toStoredRow)
  const [document, clinicRows, shared, workspaceUsers, workspaceMembers, customRoleTemplates] =
    await Promise.all([
      getConvexDocumentByLegacyId('workspaces', workspaceId) as Promise<Document | null>,
      byWorkspace('clinics'),
      readSharedRows(),
      byWorkspace('workspace_users'),
      byWorkspace('workspace_members'),
      byWorkspace('custom_role_templates'),
    ])
  if (!document) throw new Error('Workspace not found')

  // Being able to export in one clinic says nothing about the others.
  const canExport = await Promise.all(
    clinicRows.map(
      (clinic) =>
        document.owner_id === actor.userId || userHasPermission(actor.userId, clinic.id, 'export_import.export')
    )
  )
  const exported = clinicRows
    .filter((_, index) => canExport[index])
    .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? '')))
  const clinics = await Promise.all(exported.map((clinic) => readClinic(clinic.id, shared)))
  const workspace = toStoredRow(document)
  const data: ExportBundle['data'] = {
    workspace: withoutCredentials(workspace),
    workspaceUsers,
    workspaceMembers: workspaceMembers.map(withoutCredentials),
    customRoleTemplates,
    clinics,
  }
  return {
    metadata: {
      version: BUNDLE_VERSION,
      exportDate: new Date().toISOString(),
      exportedBy: { userId: actor.userId, email: actor.userEmail },
      workspaceId,
      workspaceName: String(workspace.name ?? ''),
      clinicCount: clinics.length,
      skippedClinics: clinicRows.length - clinics.length,
      recordCounts: countRows(clinics),
      checksum: checksumOf(data),
    },
    data,
  }
}
