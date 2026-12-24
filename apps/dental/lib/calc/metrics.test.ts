import { describe, expect, it } from 'vitest'
import {
  calculatePercentageChange,
  calculateWeightedRoi,
  collectedRevenueCents,
  completedBilledRevenueCents,
  compareValues,
  getPreviousPeriodRange,
  getSamePeriodLastYear,
  normalizeCostCategory,
  prorateMonthlyAmountForRange,
} from './metrics'

describe('metric contracts', () => {
  it('compares against the previous value and preserves the sign', () => {
    expect(calculatePercentageChange(35, 9)).toBe(288.9)
    expect(calculatePercentageChange(9, 35)).toBe(-74.3)
    expect(compareValues(35, 9)).toEqual({ change: 288.9, trend: 'up' })
  })

  it('does not invent 100 percent when the reference is zero', () => {
    expect(calculatePercentageChange(35, 0)).toBeNull()
    expect(compareValues(35, 0)).toEqual({ change: null, trend: null })
    expect(calculatePercentageChange(0, 0)).toBe(0)
  })

  it('builds inclusive previous ranges without timezone shifts', () => {
    expect(getPreviousPeriodRange('2026-07-01', '2026-07-31')).toEqual({
      from: '2026-06-01',
      to: '2026-06-30',
    })
  })

  it('prorates monthly amounts across month boundaries', () => {
    expect(prorateMonthlyAmountForRange(3100, '2026-01-16', '2026-01-31')).toBe(1600)
    expect(prorateMonthlyAmountForRange(2800, '2026-02-01', '2026-02-28')).toBe(2800)
    expect(prorateMonthlyAmountForRange(3100, '2026-01-31', '2026-02-01')).toBe(211)
  })

  it('takes in each month what it cost then', () => {
    const rent = (month: string) => (month < '2026-12' ? 1_000_000 : 1_200_000)
    expect(prorateMonthlyAmountForRange(rent, '2026-11-01', '2026-11-30')).toBe(1_000_000)
    // Half of November and the whole of December
    expect(prorateMonthlyAmountForRange(rent, '2026-11-16', '2026-12-31')).toBe(500_000 + 1_200_000)
  })

  it('uses aggregate revenue and cost for ROI', () => {
    expect(calculateWeightedRoi([
      { revenueCents: 200, costCents: 100 },
      { revenueCents: 1010, costCents: 1000 },
    ])).toBe(10)
    expect(calculateWeightedRoi([{ revenueCents: 100, costCents: 0 }])).toBeNull()
  })

  it('counts only cash collected from completed treatments', () => {
    expect(collectedRevenueCents({ status: 'completed', price_cents: 1000, amount_paid_cents: 400 })).toBe(400)
    expect(collectedRevenueCents({ status: 'completed', price_cents: 1000, is_paid: true })).toBe(1000)
    expect(collectedRevenueCents({ status: 'pending', price_cents: 1000, amount_paid_cents: 1000 })).toBe(0)
  })

  it('gives no income to a refunded treatment, billed or collected', () => {
    const refunded = { status: 'completed', price_cents: 1000, amount_paid_cents: 1000, is_paid: true, is_refunded: true }
    expect(completedBilledRevenueCents(refunded)).toBe(0)
    expect(collectedRevenueCents(refunded)).toBe(0)
    expect(completedBilledRevenueCents({ ...refunded, is_refunded: false })).toBe(1000)
    expect(collectedRevenueCents({ ...refunded, is_refunded: null })).toBe(1000)
  })

  it('compares whole quarters, years and month groups against whole calendar periods', () => {
    expect(getPreviousPeriodRange('2026-04-01', '2026-06-30')).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(getPreviousPeriodRange('2026-01-01', '2026-03-31')).toEqual({ from: '2025-10-01', to: '2025-12-31' })
    expect(getPreviousPeriodRange('2025-01-01', '2025-12-31')).toEqual({ from: '2024-01-01', to: '2024-12-31' })
    expect(getPreviousPeriodRange('2024-02-01', '2024-02-29')).toEqual({ from: '2024-01-01', to: '2024-01-31' })
    expect(getPreviousPeriodRange('2026-01-01', '2026-01-31')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  })

  it('keeps the same number of days for ranges that are not whole months', () => {
    expect(getPreviousPeriodRange('2026-07-06', '2026-07-12')).toEqual({ from: '2026-06-29', to: '2026-07-05' })
    expect(getPreviousPeriodRange('2026-01-01', '2026-01-15')).toEqual({ from: '2025-12-17', to: '2025-12-31' })
  })

  it('compares February with the whole February of the year before', () => {
    expect(getSamePeriodLastYear('2028-02-01', '2028-02-29')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(getSamePeriodLastYear('2029-02-01', '2029-02-28')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(getSamePeriodLastYear('2028-02-29', '2028-02-29')).toEqual({ from: '2027-02-28', to: '2027-02-28' })
    expect(getSamePeriodLastYear('2026-05-01', '2026-05-31')).toEqual({ from: '2025-05-01', to: '2025-05-31' })
    expect(getSamePeriodLastYear('2026-12-21', '2026-12-27')).toEqual({ from: '2025-12-21', to: '2025-12-27' })
  })

  it('maps planned and actual cost labels to stable categories', () => {
    expect(normalizeCostCategory('Salario asistentes')).toBe('Nómina')
    expect(normalizeCostCategory('Electricidad')).toBe('Servicios')
    expect(normalizeCostCategory('Laboratorio dental')).toBe('Insumos')
  })
})
