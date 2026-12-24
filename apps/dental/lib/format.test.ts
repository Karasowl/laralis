import { describe, expect, it } from 'vitest'
import { formatCurrency } from './format'

describe('formatCurrency', () => {
  it('shows whole cents with the symbol', () => {
    expect(formatCurrency(4680000)).toBe('$46,800.00')
    expect(formatCurrency(5, 'en')).toBe('$0.05')
  })

  it('puts the minus sign before the symbol', () => {
    expect(formatCurrency(-4680000)).toBe('-$46,800.00')
    expect(formatCurrency(-4680000, 'en')).toBe('-$46,800.00')
  })

  it('never shows a negative zero', () => {
    expect(formatCurrency(-0.4)).toBe('$0.00')
    expect(formatCurrency(-0)).toBe('$0.00')
  })
})
