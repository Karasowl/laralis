import type { ExpenseFilters } from '@/lib/types/expenses'

export { isFixedExpense } from '@/lib/calc/planned-vs-actual'

type ImportedRecord = Record<string, any>

/** Filters of the address, shared by the list and the charts so both show the same expenses */
export function readExpenseFilters(params: URLSearchParams): ExpenseFilters {
  const text = (name: string) => params.get(name) || undefined
  const flag = (name: string) => (params.get(name) ? params.get(name) === 'true' : undefined)
  const cents = (name: string) => {
    const value = params.get(name) ? Math.round(Number(params.get(name))) : NaN
    return Number.isFinite(value) ? value : undefined
  }

  return {
    category: text('category'),
    subcategory: text('subcategory'),
    vendor: text('vendor'),
    start_date: text('start_date'),
    end_date: text('end_date'),
    min_amount: cents('min_amount'),
    max_amount: cents('max_amount'),
    is_recurring: flag('is_recurring'),
    auto_processed: flag('auto_processed'),
  }
}

export function matchesExpenseFilters(row: ImportedRecord, filters: ExpenseFilters): boolean {
  const date = String(row.expense_date || '')
  const amount = Number(row.amount_cents || 0)

  if (filters.category && row.category !== filters.category) return false
  if (filters.subcategory && row.subcategory !== filters.subcategory) return false
  if (filters.vendor && !String(row.vendor || '').toLowerCase().includes(filters.vendor.toLowerCase())) return false
  if (filters.start_date && date < filters.start_date) return false
  if (filters.end_date && date > filters.end_date) return false
  if (filters.min_amount !== undefined && amount < filters.min_amount) return false
  if (filters.max_amount !== undefined && amount > filters.max_amount) return false
  // Expenses saved by Lara or imported may not have these marks
  if (filters.is_recurring !== undefined && Boolean(row.is_recurring) !== filters.is_recurring) return false
  if (filters.auto_processed !== undefined && Boolean(row.auto_processed) !== filters.auto_processed) return false
  return true
}

const order = (row: ImportedRecord) => `${row.expense_date || ''} ${row.created_at || ''}`
export const newestFirst = (a: ImportedRecord, b: ImportedRecord) => order(b).localeCompare(order(a))

/** The list with an expense that was just saved, until it is read again */
export function withSavedExpense<T extends ImportedRecord>(rows: T[], saved: T, filters: ExpenseFilters): T[] {
  const others = rows.filter((row) => row.id !== saved.id)
  if (!matchesExpenseFilters(saved, filters)) return others
  // The answer does not bring everything that the list knows about it
  return [...others, { ...rows.find((row) => row.id === saved.id), ...saved }].sort(newestFirst)
}

export const buysSupply = (row: ImportedRecord) => Boolean(row.related_supply_id && row.quantity)

/**
 * The daily job copies the supply of an expense without adding it to the stock. All the others added it,
 * also the ones that were linked while editing before the app wrote the mark there. A copy that stopped
 * being one says that its boxes added no portions.
 */
export const isInStock = (row: ImportedRecord) =>
  buysSupply(row) && row.portions_per_presentation !== 0 && (row.auto_processed === true || !row.parent_expense_id)

/** A repeated purchase: the app cannot know if the boxes of this month arrived, so somebody has to say it */
export const waitsForArrival = (row: ImportedRecord) => buysSupply(row) && !isInStock(row)
