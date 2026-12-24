import type { CategoryRow } from '@/hooks/use-categories'

/** The name of a category that comes with Laralis in the language of the person, when there is one. */
type Translate = (key: string) => string | undefined

// Old supplies store the key of their category ('insumo') and the others its name ('Insumo Médico')
const findRow = (rows: CategoryRow[], stored: string) =>
  rows.find((row) => row.display_name === stored || row.name === stored)

/** The name of one category. The ones of the clinic stay as the person wrote them. */
export function rowLabel(row: CategoryRow, translate: Translate): string {
  const isShared = row.is_system && !row.clinic_id
  return (isShared && translate(row.name ?? '')) || row.display_name || row.name || ''
}

/** What the person reads for the category that a supply stores. */
export function categoryLabel(stored: string, rows: CategoryRow[], translate: Translate): string {
  const row = findRow(rows, stored)
  return row ? rowLabel(row, translate) : translate(stored) ?? stored
}

/** The category of a new supply. A clinic that renamed the usual one no longer has it. */
export function defaultCategory(rows: CategoryRow[]): string {
  if (rows.length === 0 || findRow(rows, 'insumo')) return 'insumo'
  return rows[0].display_name || rows[0].name || ''
}

/** The options of the form. The category that the supply already has is always one of them, as it is stored. */
export function categoryOptions(stored: string, rows: CategoryRow[], translate: Translate) {
  const current = stored ? findRow(rows, stored) : undefined
  const options = rows.map((row) => ({
    value: row === current ? stored : row.display_name || row.name || '',
    label: rowLabel(row, translate),
  }))
  if (stored && !current) options.push({ value: stored, label: categoryLabel(stored, rows, translate) })
  return options.filter(({ value }, index) => value && options.findIndex((other) => other.value === value) === index)
}
