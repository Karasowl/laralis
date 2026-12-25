/**
 * The file that Settings > Export writes and Settings > Import reads. Pure functions.
 */
import { createHash } from 'crypto'
import { CLINIC_TABLES } from '@/lib/snapshots/clinic-rows'

export type Row = Record<string, unknown>

/** A clinic in the file: its own row, and the rows of each table under the name of the table in camelCase. */
export type ClinicBundle = { clinic: Row & { id: string }; recordCounts?: Record<string, number> } & Record<string, unknown>

export interface ExportBundle {
  metadata: {
    version: string
    exportDate: string
    exportedBy: { userId: string; email: string }
    workspaceId: string
    workspaceName: string
    clinicCount: number
    /** Clinics of the workspace that whoever exported it could not open. They are not in the file. */
    skippedClinics?: number
    recordCounts: Record<string, number>
    checksum: string
  }
  data: {
    workspace: Row & { id: string }
    workspaceUsers: Row[]
    workspaceMembers: Row[]
    customRoleTemplates: Row[]
    clinics: ClinicBundle[]
  }
}

/** Version 1 lost columns and its checksum was the same for any file, so it proves nothing. */
export const BUNDLE_VERSION = '2.0.0'

export type BundleProblem = 'NOT_A_BACKUP' | 'NEWER_VERSION' | 'DAMAGED' | 'NO_CLINICS'

export const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const bundleKey = (table: string) =>
  table.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())

export const checksumOf = (data: ExportBundle['data']) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex')

/** The rows of every table of a clinic. Version 1 stored a lone row or null where there could only be one. */
export function clinicRowsOf(clinic: ClinicBundle): Array<{ table: string; rows: Row[] }> {
  return CLINIC_TABLES.map((table) => {
    const value = clinic[bundleKey(table)]
    return { table, rows: (Array.isArray(value) ? value : [value]).filter(isObject) }
  })
}

export function countRows(clinics: ClinicBundle[]): Record<string, number> {
  const counts: Record<string, number> = { clinics: clinics.length }
  for (const { table, rows } of clinics.flatMap(clinicRowsOf)) {
    if (rows.length > 0) counts[table] = (counts[table] ?? 0) + rows.length
  }
  return counts
}

/** Every text found at any depth, to know which rows are mentioned. */
export function mentionedIn(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === 'string') found.add(value)
  else if (typeof value === 'object' && value !== null) Object.values(value).forEach((item) => mentionedIn(item, found))
  return found
}

/** Why a file cannot be imported, or null if it can. */
export function findProblem(file: unknown): BundleProblem | null {
  if (!isObject(file) || !isObject(file.metadata) || !isObject(file.data)) return 'NOT_A_BACKUP'
  const bundle = file as unknown as ExportBundle
  const { workspace, clinics } = bundle.data
  const version = Number.parseInt(String(bundle.metadata.version ?? '1'), 10)
  if (!isObject(workspace) || typeof workspace.id !== 'string' || !Array.isArray(clinics) || !(version >= 1)) {
    return 'NOT_A_BACKUP'
  }
  if (version > Number.parseInt(BUNDLE_VERSION, 10)) return 'NEWER_VERSION'
  if (!clinics.every((clinic) => isObject(clinic) && isObject(clinic.clinic) && typeof clinic.clinic.id === 'string')) {
    return 'NOT_A_BACKUP'
  }
  if (version >= 2 && checksumOf(bundle.data) !== bundle.metadata.checksum) return 'DAMAGED'
  return clinics.length === 0 ? 'NO_CLINICS' : null
}
