import type { NextRequest } from 'next/server'
import { isStockCounted } from '@/app/supplies/components/supply-row'
import { sendLowStockAlertPush, type StockedSupplyForPush } from '@/lib/notifications/product-push'
import type { SupplyRecord } from './supply-store'

/** The supply is already saved, so a failure here only goes to the log. */
export async function noticeLowStock(request: NextRequest, clinicId: string, supply: SupplyRecord) {
  if (!isStockCounted(supply)) return
  try {
    await sendLowStockAlertPush(request, clinicId, supply as StockedSupplyForPush)
  } catch (error) {
    console.warn('[supplies] Failed to send the low stock notice:', error)
  }
}
