/** Small decisions about prescriptions. Pure functions over the rows as Convex returns them */

// Convex checks no shape here, so a row can hold anything
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>

const CONVEX_FIELDS = [
  '_id', '_creationTime', 'legacyId', 'legacyTable', 'convex_created_at', 'convex_updated_at', 'convex_snapshot_source',
]

/** What Convex adds to each row is nobody's business outside */
export const withoutMetadata = (row: Row): Row =>
  Object.fromEntries(Object.entries(row).filter(([field]) => !CONVEX_FIELDS.includes(field)))

export const rowId = (row: Row) => String(row.id ?? row.legacyId)

/** Only those fields, with null in the ones the row does not have */
export function pick(row: Row | null | undefined, fields: string[]): Row | null {
  return row ? Object.fromEntries(fields.map((field) => [field, row[field] ?? null])) : null
}

export const patientContact = (patient: Row | null | undefined) =>
  pick(patient, ['id', 'first_name', 'last_name', 'email', 'phone'])

/** Convex stamps each row when it is saved. The id settles two rows with the same stamp */
function wasSavedBefore(a: Row, b: Row): boolean {
  if (a._creationTime !== b._creationTime) return a._creationTime < b._creationTime
  return rowId(a) < rowId(b)
}

/** One count per clinic and year: 2026-00001, 2026-00002 */
export function nextPrescriptionNumber(rows: Row[], year: string): string {
  const prefix = `${year}-`
  const last = rows.reduce((highest, { prescription_number: number }) => {
    const sequence = typeof number === 'string' && number.startsWith(prefix) ? parseInt(number.slice(prefix.length), 10) : 0
    return Math.max(highest, sequence || 0)
  }, 0)
  return `${prefix}${String(last + 1).padStart(5, '0')}`
}

/** Two people can take the same number at once. The prescription saved first keeps it */
export function isNumberTakenFirst(rows: Row[], id: string): boolean {
  const own = rows.find((row) => rowId(row) === id)
  if (!own) return false
  return rows.some(
    (row) => row !== own && row.prescription_number === own.prescription_number && wasSavedBefore(row, own)
  )
}

/**
 * Two people can save the medicines of the same prescription at once. The list that started
 * last is the one that stays, and each list saves its first medicine before the others.
 */
export function isListReplacedLater(rows: Row[], firstItemId: string): boolean {
  const own = rows.find((row) => rowId(row) === firstItemId)
  return !own || rows.some((row) => row.sort_order === 0 && wasSavedBefore(own, row))
}

/** In the order they were written. Old prescriptions have every medicine in position 0 */
export function inOrder(items: Row[]): Row[] {
  return [...items].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
}

export function endsBeforeItStarts(dates: { prescription_date?: string | null; valid_until?: string | null }): boolean {
  return Boolean(dates.valid_until && dates.prescription_date && dates.valid_until < dates.prescription_date)
}
