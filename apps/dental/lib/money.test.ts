import { describe, expect, it } from 'vitest'
import { formatChartAxis, formatCompactCurrency, formatCurrency, parseMoney } from './money'

describe('short amounts for charts', () => {
  it('shortens thousands and millions', () => {
    expect(formatCompactCurrency(95000)).toBe('$950')
    expect(formatCompactCurrency(150000)).toBe('$1.5 mil')
    expect(formatCompactCurrency(4680000)).toBe('$47 mil')
    expect(formatCompactCurrency(250000000)).toBe('$2.5M')
    expect(formatCompactCurrency(4680000, 'en-US')).toBe('$47K')
  })

  it('puts the minus sign before the symbol', () => {
    expect(formatCompactCurrency(-95000)).toBe('-$950')
    expect(formatCompactCurrency(-150000)).toBe('-$1.5 mil')
    expect(formatCompactCurrency(-4680000)).toBe('-$47 mil')
    expect(formatCompactCurrency(-250000000)).toBe('-$2.5M')
    expect(formatChartAxis(-46800)).toBe('-$47 mil')
    expect(formatChartAxis(-950)).toBe('-$950')
  })

  it('takes cents in formatCompactCurrency and pesos in formatChartAxis', () => {
    expect(formatChartAxis(46800)).toBe(formatCompactCurrency(4680000))
  })
})

describe('full amounts', () => {
  it('keeps the sign and the cents', () => {
    expect(formatCurrency(-4680050)).toBe('-$46,800.50')
  })

  it('reads what a person types without losing a cent', () => {
    expect(parseMoney('$1,234.56')).toBe(123456)
    expect(parseMoney('1234.5')).toBe(123450)
    expect(parseMoney('-0.99')).toBe(-99)
    expect(parseMoney('')).toBe(0)
  })

  it('has no negative zero', () => {
    expect(formatCurrency(-0)).toBe(formatCurrency(0))
  })
})
