/**
 * What a backup keeps and what has to change to go back to it. Pure functions: nothing here
 * reads or writes the database.
 */
import { CHILD_TABLES, CLINIC_TABLES, type ClinicRows, type StoredRow } from './clinic-rows'
import type { RowOperation } from './row-batch'

/**
 * Restoring an old backup must not change who can enter the clinic, which accounts and
 * devices are connected to it, or the messages waiting to be retried. These tables are
 * neither saved nor restored. Backups made before this list existed do contain some of them.
 */
const NOT_IN_BACKUPS = new Set([
  'clinic_snapshots',
  'clinic_users',
  'invitations',
  'clinic_google_calendar',
  'push_subscriptions',
  'notification_retry_queue',
  'workspace_activity',
])

/** Records of what already happened. Restoring brings back the missing ones and removes none. */
const HISTORY_TABLES = new Set([
  'action_logs',
  'email_notifications',
  'sms_notifications',
  'whatsapp_notifications',
  'push_notifications',
])

export const BACKUP_TABLES: readonly string[] = CLINIC_TABLES.filter((table) => !NOT_IN_BACKUPS.has(table))

/** Format 1 are the backups without this number. They missed rows without saying so. */
export const BACKUP_FORMAT = 2

// Format 1 only looked for rows with clinic_id, which the app does not save in these tables.
const INCOMPLETE_IN_FORMAT_1 = new Set(['service_supplies', 'ai_feedback'])

const CLINIC_IDENTITY = ['id', 'workspace_id', 'created_at', 'is_active']
const SECRET_FIELD = /token|secret|password|api_?key/i

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The same value without the credentials it carries at any depth. */
export function withoutCredentials<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutCredentials) as T
  if (!isObject(value)) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, child]) => !SECRET_FIELD.test(key) || isObject(child))
      .map(([key, child]) => [key, withoutCredentials(child)])
  ) as T
}

/** Puts the credentials of today back into settings that were saved without them. */
function withCurrentCredentials(settings: unknown, current: unknown): unknown {
  if (!isObject(settings) || !isObject(current)) return settings
  const merged: Json = { ...settings }
  for (const [key, value] of Object.entries(current)) {
    if (SECRET_FIELD.test(key) && !isObject(value)) merged[key] = value
    else if (key in merged) merged[key] = withCurrentCredentials(merged[key], value)
  }
  return merged
}

/** The settings of the clinic that a backup keeps, such as its hours and its discount. */
export function clinicSettings(clinic: Json): Json {
  return withoutCredentials(Object.fromEntries(Object.entries(clinic).filter(([key]) => !CLINIC_IDENTITY.includes(key))))
}

function sameRow(left: unknown, right: unknown): boolean {
  if (left === right) return true
  // Convex leaves out what Postgres stored as NULL.
  if (left == null && right == null) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => sameRow(item, right[index]))
  }
  if (!isObject(left) || !isObject(right)) return false
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => sameRow(left[key], right[key]))
}

/** Reminders already sent, cancelled or late must never go out because of a restore. */
function safeReminder(saved: StoredRow, current: StoredRow | undefined, now: string): StoredRow {
  if (saved.status !== 'pending') return saved
  if (current && current.status !== 'pending') return current
  if (String(saved.scheduled_for ?? '') > now) return saved
  return { ...saved, status: 'cancelled', error_message: 'Its time had passed when the backup was restored' }
}

/** Keeps only rows that belong to this clinic, whatever the file says. */
function ownRows(data: Record<string, StoredRow[]>, clinicId: string): ClinicRows {
  const own: ClinicRows = {}
  for (const table of BACKUP_TABLES) {
    if (!data[table]) continue
    const parents = CHILD_TABLES.find((child) => child.table === table)?.parents ?? []
    own[table] = data[table].filter(
      (row) =>
        row?.id &&
        (row.clinic_id === clinicId ||
          (row.clinic_id == null &&
            parents.some((parent) => own[parent.table]?.some((candidate) => candidate.id === String(row[parent.column])))))
    )
  }
  return own
}

export interface RestorePlan {
  operations: RowOperation[]
  /** Rows of the backup that end up stored, per table. */
  restored: Record<string, number>
  /** Rows of today that are not in the backup, per table. */
  removed: Record<string, number>
}

export function planRestore(params: {
  clinicId: string
  data: Record<string, StoredRow[]>
  current: ClinicRows
  format: number
  mode: 'replace' | 'merge'
  now: string
}): RestorePlan {
  const { clinicId, data, current, format, mode, now } = params
  const plan: RestorePlan = { operations: [], restored: {}, removed: {} }
  const removals: RowOperation[] = []

  for (const [table, rows] of Object.entries(ownRows(data, clinicId))) {
    const today = new Map((current[table] ?? []).map((row) => [row.id, row]))
    const saved = new Set(rows.map((row) => row.id))
    const onlyAdds = mode === 'merge' || HISTORY_TABLES.has(table)

    for (const savedRow of rows) {
      const currentRow = today.get(savedRow.id)
      const row = table === 'scheduled_reminders' ? safeReminder(savedRow, currentRow, now) : savedRow
      if (currentRow && (onlyAdds || sameRow(row, currentRow))) continue
      plan.operations.push({ op: 'put', table, row })
    }
    plan.restored[table] = rows.length

    const trusted = format >= 2 || !INCOMPLETE_IN_FORMAT_1.has(table)
    if (onlyAdds || !trusted) continue
    const extra = [...today.keys()].filter((id) => !saved.has(id))
    extra.forEach((id) => removals.push({ op: 'delete', table, id }))
    if (extra.length > 0) plan.removed[table] = extra.length
  }

  plan.operations.push(...removals)
  return plan
}

/** The clinic as it has to be stored to recover its settings, or null if nothing changes. */
export function restoredClinic(clinic: StoredRow, settings: Json): StoredRow | null {
  const next = { ...clinic, ...(withCurrentCredentials(settings, clinic) as Json), id: clinic.id }
  for (const key of CLINIC_IDENTITY) next[key as keyof typeof next] = clinic[key] as never
  // A setting that did not exist yet when the backup was made goes back to not existing.
  for (const key of Object.keys(clinic)) {
    if (!(key in settings) && !CLINIC_IDENTITY.includes(key) && !SECRET_FIELD.test(key)) delete next[key as keyof typeof next]
  }
  return sameRow(next, clinic) ? null : next
}
