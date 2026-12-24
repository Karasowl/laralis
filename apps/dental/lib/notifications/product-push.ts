import { NextRequest } from 'next/server'
import { getPushNotificationServiceForRequest } from '@/lib/notifications/qa'

export type StockedSupplyForPush = {
  id: string
  name: string
  stock_quantity?: number | null
  min_stock_alert?: number | null
}

// What the list of supplies uses when nobody wrote a minimum.
const DEFAULT_MIN_STOCK = 10

export function isLowStockSupply(supply: StockedSupplyForPush): boolean {
  const stockQuantity = Number(supply.stock_quantity ?? 0)
  const minStockAlert = Number(supply.min_stock_alert ?? DEFAULT_MIN_STOCK)

  return Number.isFinite(stockQuantity) && Number.isFinite(minStockAlert) && stockQuantity <= minStockAlert
}

export async function sendLowStockAlertPush(
  request: NextRequest,
  clinicId: string,
  supply: StockedSupplyForPush
) {
  if (!isLowStockSupply(supply)) {
    return null
  }

  const portions = Number(supply.stock_quantity ?? 0)
  return getPushNotificationServiceForRequest(request).sendNotificationToClinic({
    clinicId,
    notificationType: 'low_stock_alert',
    payload: {
      title: 'Inventario bajo',
      body: `${portions === 1 ? 'Queda 1 porción' : `Quedan ${portions} porciones`} de ${supply.name}`,
      icon: '/icons/icon-192x192.png',
      url: '/supplies',
      tag: `low-stock-${supply.id}`,
      requireInteraction: true,
    },
  })
}
