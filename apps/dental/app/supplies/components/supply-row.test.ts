import { describe, expect, it } from 'vitest'
import type { Supply } from '@/lib/types'
import { stockStatus, supplyRow } from './supply-row'

describe('stockStatus', () => {
  it.each([
    [{ stock_quantity: 40, min_stock_alert: 5 }, 'ok'],
    [{ stock_quantity: 5, min_stock_alert: 5 }, 'low'],
    [{ stock_quantity: 1, min_stock_alert: 0 }, 'ok'],
    [{ stock_quantity: 0, min_stock_alert: 0 }, 'out'],
  ])('reads %o as %s', (supply, status) => {
    expect(stockStatus(supply)).toBe(status)
  })

  it('uses the defaults of a new supply when an old row lacks the fields', () => {
    expect(stockStatus({})).toBe('out')
    expect(stockStatus({ stock_quantity: 10 })).toBe('low')
    expect(stockStatus({ stock_quantity: 11 })).toBe('ok')
  })
})

it('gives the filter the same number that the person types', () => {
  expect(supplyRow({ price_cents: 1999 } as Supply, 'Insumo').price_pesos).toBe(Number('19.99'))
})
