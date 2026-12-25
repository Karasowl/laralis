import { describe, expect, it } from 'vitest'
import type { Supply } from '@/lib/types'
import { hasPortions, isStockCounted, minStock, stockStatus, supplyRow } from './supply-row'

describe('stockStatus', () => {
  it.each([
    [{ stock_quantity: 40, min_stock_alert: 5 }, 'ok'],
    [{ stock_quantity: 5, min_stock_alert: 5 }, 'low'],
    [{ stock_quantity: 1, min_stock_alert: 0 }, 'ok'],
    [{ stock_quantity: 0, min_stock_alert: 0, stock_counted: true }, 'out'],
  ])('reads %o as %s', (supply, status) => {
    expect(stockStatus(supply)).toBe(status)
  })

  it('uses the defaults of a new supply when an old row lacks the fields', () => {
    expect(stockStatus({ stock_counted: true })).toBe('out')
    expect(stockStatus({ stock_quantity: 10 })).toBe('low')
    expect(stockStatus({ stock_quantity: 11 })).toBe('ok')
  })
})

it('warns with the number of each supply, which starts in 10 and may be zero', () => {
  expect([{}, { min_stock_alert: 0 }, { min_stock_alert: 25 }].map(minStock)).toEqual([10, 0, 25])
})

it('knows that the portions are missing in an old row', () => {
  expect([{ portions: 25 }, { portions: 0 }, {}].map(hasPortions)).toEqual([true, false, false])
})

describe('a supply that nobody counted', () => {
  const captured = { stock_quantity: 0, min_stock_alert: 10 }

  it('gives no warning, because its zero does not say that there is none', () => {
    expect(isStockCounted(captured)).toBe(false)
    expect(stockStatus(captured)).toBe('ok')
    expect(supplyRow(captured as Supply, 'Insumo').stock_status).toBe('uncounted')
  })

  it.each([
    ['somebody writes how much there is', { ...captured, stock_quantity: 4 }, 'low'],
    ['somebody writes that there is none', { ...captured, stock_counted: true }, 'out'],
    ['the box of a purchase was used', { ...captured, last_purchase_date: '2026-11-03' }, 'out'],
  ])('warns once %s', (_when, supply, status) => {
    expect(isStockCounted(supply)).toBe(true)
    expect(supplyRow(supply as Supply, 'Insumo').stock_status).toBe(status)
  })
})

it('gives the filter the same number that the person types', () => {
  expect(supplyRow({ price_cents: 1999 } as Supply, 'Insumo').price_pesos).toBe(Number('19.99'))
})
