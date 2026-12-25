import { describe, expect, it } from 'vitest'
import { formatCurrency, formatDate } from './format'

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

describe('formatDate', () => {
  it('shows the day that was saved', () => {
    expect(formatDate('2026-12-05')).toBe('5 de diciembre de 2026')
    expect(formatDate('2026-12-05T00:00:00Z', 'en')).toBe('December 5, 2026')
  })

  it('shows a dash instead of failing with a date that cannot be read', () => {
    const saved = ['', 'ayer', '2026-1x-05', new Date(NaN), null as unknown as string]
    for (const date of saved) expect(formatDate(date)).toBe('-')
  })
})
