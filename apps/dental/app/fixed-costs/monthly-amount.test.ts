import { describe, expect, it } from 'vitest'
import { toMonthlyCents } from './monthly-amount'

describe('monthly amount of a fixed cost', () => {
  it.each([
    ['monthly', 1850000, 1850000],
    ['weekly', 100000, 433333], // 1,000.00 x 52 weeks / 12 months
    ['biweekly', 500000, 1083333], // 5,000.00 x 26 payments / 12 months
    ['quarterly', 300000, 100000],
    ['yearly', 1200000, 100000],
    ['yearly', 999999999, 83333333],
  ] as const)('%s of %i cents is %i cents a month', (frequency, paid, monthly) => {
    expect(toMonthlyCents(paid, frequency)).toBe(monthly)
  })
})
