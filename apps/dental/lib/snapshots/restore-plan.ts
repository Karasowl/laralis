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

const isAccount = (settings: Json) =>
  Object.entries(settings).some(([key, value]) => SECRET_FIELD.test(key) && Boolean(value) && !isObject(value))

const holdsCredentials = (settings: Json): boolean =>
  isAccount(settings) || Object.values(settings).some((value) => isObject(value) && holdsCredentials(value))

/**
 * Puts the credentials of today back into settings that were saved without them. A connected
 * account stays whole: the key of one is no use with the number of another.
 */
function withCurrentCredentials(settings: unknown, current: unknown): unknown {
  if (!isObject(settings) || !isObject(current)) return settings
  const merged: Json = { ...settings }
  for (const [key, value] of Object.entries(current)) {
    if (!isObject(value)) {
      if (SECRET_FIELD.test(key)) merged[key] = value
    } else if (isAccount(value)) merged[key] = value
    else if (isObject(merged[key])) merged[key] = withCurrentCredentials(merged[key], value)
    else if (holdsCredentials(value)) merged[key] = value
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
  return Object.keys({ ...left, ...right }).every((key) => sameRow(left[key], right[key]))
}

/** Reminders already sent, cancelled or late must never go out because of a restore. */
export function safeReminder(saved: StoredRow, current: StoredRow | undefined, now: string): StoredRow {
  if (saved.status !== 'pending') return saved
  if (current && current.status !== 'pending') return current
  if (String(saved.scheduled_for ?? '') > now) return saved
  return { ...saved, status: 'cancelled', error_message: 'Its time had passed when the backup was restored' }
}

const parentsOf = (table: string) => CHILD_TABLES.find((child) => child.table === table)?.parents ?? []

/**
 * Tables where a row that is not in the backup did not exist. Format 1 saved a table that it
 * could not read as an empty one, and the rows that hang from it say nothing either.
 */
function completeTables(data: Record<string, StoredRow[]>, format: number): Set<string> {
  const complete = new Set<string>()
  for (const table of BACKUP_TABLES) {
    const isWhole = format >= 2 || (data[table]?.length > 0 && !INCOMPLETE_IN_FORMAT_1.has(table))
    if (data[table] && isWhole && parentsOf(table).every((parent) => complete.has(parent.table))) complete.add(table)
  }
  return complete
}

/**
 * What the patients have in favor comes from their treatments, and both have to be of the same day. If
 * not, a treatment would be paid again while its money is still in favor of the patient. A backup that
 * does not mention it is from before it existed, when nobody had any.
 */
function withCreditOfThatDay(data: Record<string, StoredRow[]>, complete: Set<string>): Record<string, StoredRow[]> {
  if (data.patient_credits || !complete.has('treatments')) return data
  complete.add('patient_credits')
  return { ...data, patient_credits: [] }
}

/** Keeps only rows that belong to this clinic, whatever the file says. */
function ownRows(data: Record<string, StoredRow[]>, clinicId: string, current: ClinicRows, complete: Set<string>): ClinicRows {
  const own: ClinicRows = {}
  // Without the parents of that day, the ones of today are what there is to hang a row from.
  const candidates = (table: string) => [...(own[table] ?? []), ...(complete.has(table) ? [] : (current[table] ?? []))]
  for (const table of BACKUP_TABLES) {
    if (!data[table]) continue
    const parents = parentsOf(table).map(({ table: parent, column }) => ({
      column,
      ids: new Set(candidates(parent).map((row) => row.id)),
    }))
    own[table] = data[table].filter(
      (row) =>
        row?.id &&
        (row.clinic_id === clinicId ||
          (row.clinic_id == null && parents.some(({ column, ids }) => ids.has(String(row[column])))))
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
  /** Tables that keep rows of today because the backup may not have been able to read them. */
  kept: string[]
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
  const plan: RestorePlan = { operations: [], restored: {}, removed: {}, kept: [] }
  const removals: RowOperation[] = []
  const complete = completeTables(data, format)
  const saved = withCreditOfThatDay(data, complete)

  for (const [table, rows] of Object.entries(ownRows(saved, clinicId, current, complete))) {
    const today = new Map((current[table] ?? []).map((row) => [row.id, row]))
    const savedIds = new Set(rows.map((row) => row.id))
    const onlyAdds = mode === 'merge' || HISTORY_TABLES.has(table)

    for (const savedRow of rows) {
      const currentRow = today.get(savedRow.id)
      const row = table === 'scheduled_reminders' ? safeReminder(savedRow, currentRow, now) : savedRow
      if (currentRow && (onlyAdds || sameRow(row, currentRow))) continue
      plan.operations.push({ op: 'put', table, row })
    }
    plan.restored[table] = rows.length

    const extra = Array.from(today.keys()).filter((id) => !savedIds.has(id))
    if (onlyAdds || extra.length === 0) continue
    if (!complete.has(table)) {
      if (!INCOMPLETE_IN_FORMAT_1.has(table)) plan.kept.push(table)
      continue
    }
    extra.forEach((id) => removals.push({ op: 'delete', table, id }))
    plan.removed[table] = extra.length
  }

  plan.operations.push(...removals)
  return plan
}

/**
 * The clinic as it has to be stored to recover its settings, or null if nothing changes.
 * A setting that did not exist yet when the backup was made goes back to not existing.
 */
export function restoredClinic(clinic: StoredRow, settings: Json): StoredRow | null {
  const identity = Object.fromEntries(Object.entries(clinic).filter(([key]) => CLINIC_IDENTITY.includes(key)))
  const next = { ...(withCurrentCredentials(settings, clinic) as Json), ...identity, id: clinic.id }
  return sameRow(next, clinic) ? null : next
}
