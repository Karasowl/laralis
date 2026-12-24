import type { Supply } from '@/lib/types'

// What a new supply gets when nobody writes a minimum
export const DEFAULT_MIN_STOCK = 10

export type StockStatus = 'out' | 'low' | 'ok'

/** The stock is counted in portions, the same as its minimum. */
export function stockStatus({ stock_quantity, min_stock_alert }: Partial<Supply>): StockStatus {
  const stock = stock_quantity ?? 0
  if (stock <= 0) return 'out'
  return stock <= (min_stock_alert ?? DEFAULT_MIN_STOCK) ? 'low' : 'ok'
}

/** A supply with the values that the list shows, sorts and filters by. */
export interface SupplyRow extends Supply {
  category_name: string
  stock_status: StockStatus
}
