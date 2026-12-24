import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const send = vi.hoisted(() => vi.fn())
vi.mock('@/lib/notifications/qa', () => ({
  getPushNotificationServiceForRequest: () => ({ sendNotificationToClinic: send }),
}))

import { isLowStockSupply, sendLowStockAlertPush } from './product-push'

describe('low stock alert', () => {
  beforeEach(() => send.mockReset())

  it('uses the same minimum as the list of supplies when nobody wrote one', () => {
    const supply = { id: 's', name: 'Guantes' }
    expect(isLowStockSupply({ ...supply, stock_quantity: 5 })).toBe(true)
    expect(isLowStockSupply({ ...supply, stock_quantity: 11, min_stock_alert: null })).toBe(false)
    expect(isLowStockSupply({ ...supply, stock_quantity: 5, min_stock_alert: 0 })).toBe(false)
    expect(isLowStockSupply({ ...supply, stock_quantity: 5, min_stock_alert: 5 })).toBe(true)
  })

  it('counts portions, one or many', async () => {
    const text = async (stock_quantity: number) => {
      await sendLowStockAlertPush({} as NextRequest, 'clinic', { id: 's', name: 'Resina A2', stock_quantity, min_stock_alert: 3 })
      return send.mock.lastCall?.[0].payload.body
    }
    expect(await text(1)).toBe('Queda 1 porción de Resina A2')
    expect(await text(3)).toBe('Quedan 3 porciones de Resina A2')
  })
})
