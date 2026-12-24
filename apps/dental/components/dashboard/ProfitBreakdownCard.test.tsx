import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { ProfitBreakdownCard } from './ProfitBreakdownCard'

const answer = (real: number, theoretical: number, difference: number) => ({
  revenue_cents: 1_000_000,
  billed_revenue_cents: 1_200_000,
  accounts_receivable_cents: 200_000,
  costs: { variable_cents: 100_000, configured_fixed_cents: 300_000, depreciation_cents: 0, expenses_cents: 1_000_000 - real },
  profits: { real_profit_cents: real, theoretical_profit_cents: theoretical, difference_cents: difference, gross_profit_cents: 1_100_000, real_margin_pct: 50 },
}) as unknown as ProfitAnalysisData

describe('ProfitBreakdownCard', () => {
  it('compares the two profits that it shows, whatever else the answer calls a difference', () => {
    render(<ProfitBreakdownCard data={answer(500_000, 800_000, 40_000)} />)

    expect(screen.getByText('realBelowTheoretical')).toBeTruthy()
    expect(screen.queryByText('realAboveTheoretical')).toBeNull()
  })
})
