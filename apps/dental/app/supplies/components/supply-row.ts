import type { Supply } from '@/lib/types'

// What a new supply gets when nobody writes a minimum
export const DEFAULT_MIN_STOCK = 10

export type StockStatus = 'out' | 'low' | 'ok'

/**
 * A supply that was captured only to know what a service costs has a zero that nobody counted. It counts
 * from the moment that somebody writes how much there is, or that a purchase adds to it.
 */
export const isStockCounted = ({ stock_quantity, stock_counted, last_purchase_date }: Partial<Supply>): boolean =>
  Boolean(Number(stock_quantity) || stock_counted || last_purchase_date)

/** The stock is counted in portions, the same as its minimum. What nobody counted gives no warning. */
export function stockStatus(supply: Partial<Supply>): StockStatus {
  if (!isStockCounted(supply)) return 'ok'
  const { stock_quantity, min_stock_alert } = supply
  const stock = stock_quantity ?? 0
  if (stock <= 0) return 'out'
  return stock <= (min_stock_alert ?? DEFAULT_MIN_STOCK) ? 'low' : 'ok'
}

/** A supply with the values that the list shows, sorts and filters by. */
export interface SupplyRow extends Supply {
  category_name: string
  stock_status: StockStatus | 'uncounted'
  /** In pesos, the way the filter is typed. In cents, 19.99 x 100 falls short of 1999 */
  price_pesos: number
}

export const supplyRow = (supply: Supply, categoryName: string): SupplyRow => ({
  ...supply,
  category_name: categoryName,
  stock_status: isStockCounted(supply) ? stockStatus(supply) : 'uncounted',
  price_pesos: supply.price_cents / 100,
})
