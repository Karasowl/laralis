/**
 * Creates a new workspace with the content of a file. Everything is stored or nothing is.
 *
 * Every row is copied whole. Only what ties it to the place it came from changes: its ids.
 */
import { listConvexTable } from '@/lib/convex/server'
import { applyAllOrNothing, BACKUP_TABLES, withoutCredentials, type RowOperation } from '@/lib/snapshots'
import { CHILD_TABLES } from '@/lib/snapshots/clinic-rows'
import { safeReminder } from '@/lib/snapshots/restore-plan'
import { ownerMemberships } from '@/lib/workspace-lifecycle'
import { clinicRowsOf, isObject, type ClinicBundle, type ExportBundle, type Row } from './bundle'
import { readSharedRows, SHARED_TABLES } from './exporter'

const CHILDREN = new Set(CHILD_TABLES.map((child) => child.table))
const isSharedTable = (table: string) => (SHARED_TABLES as readonly string[]).includes(table)

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const REFERENCE = /_ids?$/
// Ids of people, and ids that Google, Meta, Twilio or the mail service gave.
const NOT_A_ROW = /(^|_)user_id$|^(provider|google|channel|external|calendar|ad)_/

interface ImportContext {
  userId: string
  now: string
  /** Ids of the rows of the system, which already exist here and are not copied. */
  sharedIds: Set<string>
  /** Addresses of public booking pages in use. */
  takenSlugs: Set<string>
}

export interface ImportPlan {
  workspaceId: string
  clinicIds: string[]
  operations: RowOperation[]
  recordsImported: Record<string, number>
}

/**
 * Gives a new id to every row and changes every mention of the old one. A reference to a row
 * that is not in the file also gets a new id: left alone, it could point to a row of someone
 * else who is still here.
 */
function relinker(sharedIds: Set<string>) {
  const ids = new Map<string, string>()
  const newId = (old: unknown) => {
    if (typeof old !== 'string' || !old) return crypto.randomUUID()
    if (!ids.has(old)) ids.set(old, crypto.randomUUID())
    return ids.get(old)!
  }
  const relink = (value: unknown, column = ''): unknown => {
    if (typeof value === 'string') {
      if (sharedIds.has(value)) return value
      if (ids.has(value)) return ids.get(value)
      return UUID.test(value) && REFERENCE.test(column) && !NOT_A_ROW.test(column) ? newId(value) : value
    }
    if (Array.isArray(value)) return value.map((item) => relink(item, column))
    if (!isObject(value)) return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, relink(item, key)]))
  }
  return { newId, relink: (row: Row) => relink(row) as Row }
}

/** The patients would get every message twice, from the original clinic and from its copy. */
function paused(settings: unknown): unknown {
  if (!isObject(settings)) return settings
  return Object.fromEntries(
    Object.entries(settings).map(([key, value]) => [key, /^(email_)?enabled$/.test(key) ? false : paused(value)])
  )
}

function clinicCopy(clinic: Row, takenSlugs: Set<string>): Row {
  const copy = { ...withoutCredentials(clinic) }
  if (copy.notification_settings) copy.notification_settings = paused(copy.notification_settings)
  if (copy.slug && takenSlugs.has(String(copy.slug))) {
    // Two clinics with one address would mix their bookings.
    copy.slug = null
    if (isObject(copy.booking_config)) copy.booking_config = { ...copy.booking_config, enabled: false }
  }
  return copy
}

/** Rows to copy. Neither the team, nor the devices, nor the connections of the original clinic come along. */
function rowsToCopy(clinic: ClinicBundle, context: ImportContext) {
  const isShared = (table: string, row: Row) =>
    isSharedTable(table) && !row.clinic_id && context.sharedIds.has(String(row.id))
  return clinicRowsOf(clinic)
    .filter(({ table }) => BACKUP_TABLES.includes(table))
    .map(({ table, rows }) => ({ table, rows: rows.filter((row) => !isShared(table, row)) }))
}

export function planImport({ metadata, data }: ExportBundle, context: ImportContext): ImportPlan {
  const { userId, now } = context
  const { newId, relink } = relinker(context.sharedIds)
  const roles = Array.isArray(data.customRoleTemplates) ? data.customRoleTemplates.filter(isObject) : []
  const clinics = data.clinics.map((bundle) => ({ clinic: bundle.clinic, tables: rowsToCopy(bundle, context) }))

  // Every row needs its new id before the first mention of it is changed.
  const workspaceId = newId(data.workspace.id)
  for (const row of roles) newId(row.id)
  for (const { clinic, tables } of clinics) {
    newId(clinic.id)
    for (const { rows } of tables) rows.forEach((row) => newId(row.id))
  }

  const operations: RowOperation[] = []
  const recordsImported: Record<string, number> = { clinics: clinics.length }
  const put = (table: string, row: Row, fixed: Row) => {
    operations.push({ op: 'put', table, row: { ...relink(row), ...fixed, id: newId(row.id) } })
  }

  for (const { clinic, tables } of clinics) {
    const clinicId = newId(clinic.id)
    for (const { table, rows } of tables) {
      if (rows.length > 0) recordsImported[table] = (recordsImported[table] ?? 0) + rows.length
      for (const row of rows) {
        const stored = table === 'scheduled_reminders' ? safeReminder({ ...row, id: String(row.id) }, undefined, now) : row
        put(table, stored, {
          // Rows that hang from another one may not say which clinic they belong to.
          ...(CHILDREN.has(table) && !row.clinic_id ? {} : { clinic_id: clinicId }),
          ...('workspace_id' in row ? { workspace_id: workspaceId } : {}),
        })
      }
    }
  }
  for (const role of roles) put('custom_role_templates', role, { workspace_id: workspaceId })
  for (const { clinic } of clinics) put('clinics', clinicCopy(clinic, context.takenSlugs), { workspace_id: workspaceId })

  // Last, so nobody can open a workspace that is not complete.
  const clinicIds = clinics.map(({ clinic }) => newId(clinic.id))
  operations.push(...ownerMemberships({ userId, workspaceId, clinicIds, now }))
  put('workspaces', data.workspace, {
    name: `${metadata.workspaceName || data.workspace.name || ''} (${now.slice(0, 10)})`.trim(),
    slug: `import-${workspaceId}`,
    owner_id: userId,
    status: 'active',
    is_active: true,
    onboarding_completed: true,
    created_at: now,
    updated_at: now,
  })
  return { workspaceId, clinicIds, operations, recordsImported }
}

export async function importWorkspace(bundle: ExportBundle, userId: string): Promise<Omit<ImportPlan, 'operations'>> {
  const [shared, types, clinics] = await Promise.all([
    readSharedRows(),
    listConvexTable('category_types', 10_000) as Promise<Row[]>,
    listConvexTable('clinics', 10_000) as Promise<Row[]>,
  ])
  const sharedRows: Row[] = [...shared.categories, ...shared.medications, ...types]
  const { operations, ...result } = planImport(bundle, {
    userId,
    now: new Date().toISOString(),
    sharedIds: new Set(sharedRows.map((row) => String(row.id ?? row.legacyId))),
    takenSlugs: new Set(clinics.map((clinic) => String(clinic.slug ?? '')).filter(Boolean)),
  })
  await applyAllOrNothing(operations, () => null)
  return result
}
