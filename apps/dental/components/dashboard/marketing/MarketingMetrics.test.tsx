import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MarketingMetrics as MarketingMetricsData } from '@/hooks/use-marketing-metrics'
import { MarketingMetrics } from './MarketingMetrics'

const answer = (marketingExpensesCents: number, newPatientsCount: number): MarketingMetricsData => ({
  period: 30,
  dateRange: { start: '2026-05-01', end: '2026-05-31' },
  metrics: {
    cac: { cents: 0, formatted: '' },
    ltv: { cents: 0, formatted: '' },
    conversionRate: { value: 0, formatted: '' },
    ltvCacRatio: { value: 0, formatted: '', quality: { label: 'unknown', color: 'gray', message: '' } },
  },
  rawData: { marketingExpensesCents, newPatientsCount, totalPatients: 0, totalRevenueCents: 0, convertedPatients: 0 },
})

describe('MarketingMetrics', () => {
  it.each([
    ['nothing was spent and nobody came', 0, 0, 'cac_no_spend'],
    ['nothing was spent and patients came', 0, 4, 'cac_no_spend'],
    ['money was spent and nobody came', 660_000, 0, 'cac_no_patients'],
    ['money was spent and patients came', 660_000, 20, 'cac_description'],
  ])('explains the cost of a patient when %s', (_, spend, patients, note) => {
    render(<MarketingMetrics data={answer(spend, patients)} roas={null} />)
    expect(screen.getByText(note)).toBeTruthy()
  })

  it('does not judge the ads by patients who were not billed yet', () => {
    const data = answer(660_000, 20)
    const critical = { value: 0, formatted: '', quality: { label: 'critical', color: 'red', message: '' } } as const
    const billed = (cents: number, value: number) => ({
      ...data,
      metrics: { ...data.metrics, ltv: { cents, formatted: '' }, ltvCacRatio: { ...critical, value } },
    }) as MarketingMetricsData

    const { rerender } = render(<MarketingMetrics data={billed(0, 0)} roas={null} />)
    expect(screen.getByText('ratio_no_data')).toBeTruthy()
    expect(screen.queryByText('critical')).toBeNull()

    rerender(<MarketingMetrics data={billed(16_500, 0.5)} roas={null} />)
    expect(screen.getByText('0.5x')).toBeTruthy()
    expect(screen.getByText('critical')).toBeTruthy()
  })

  it.each([
    ['only the period', {}, 'ltv_tooltip_period'],
    ['the whole history of the clinic', { lifetimeRevenueCents: 9_000_000, lifetimePatients: 30 }, 'ltv_tooltip'],
  ])('explains what a patient leaves when the server looks at %s', async (_, history, explanation) => {
    const data = answer(660_000, 20)
    render(<MarketingMetrics data={{ ...data, rawData: { ...data.rawData, ...history } }} roas={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'ltv' }))
    expect(await screen.findByText(explanation)).toBeTruthy()
  })
})
