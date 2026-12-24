import { fireEvent, render, screen } from '@testing-library/react'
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

  it('explains when a payment counts, next to the money that came in', () => {
    render(<ProfitBreakdownCard data={answer(500_000, 800_000, 40_000)} />)

    fireEvent.click(screen.getByRole('button', { name: 'revenue' }))
    expect(screen.getByText('revenueTooltip')).toBeTruthy()
  })

  it('says which days the configured costs are of', () => {
    const { rerender } = render(<ProfitBreakdownCard data={answer(500_000, 800_000, 40_000)} />)
    expect(screen.getByText('theoreticalProfitUntilToday')).toBeTruthy()

    rerender(<ProfitBreakdownCard data={answer(500_000, 800_000, 40_000)} isFinished />)
    expect(screen.getByText('theoreticalProfitSubtitle')).toBeTruthy()
  })

  // The configured costs of the period are there before anything happens in it
  const empty = {
    ...answer(0, -300_000, 300_000),
    revenue_cents: 0,
    billed_revenue_cents: 0,
    accounts_receivable_cents: 0,
    costs: { variable_cents: 0, configured_fixed_cents: 300_000, depreciation_cents: 0, expenses_cents: 0 },
  } as unknown as ProfitAnalysisData

  it('does not give good news about a period without income or expenses', () => {
    render(<ProfitBreakdownCard data={empty} />)

    expect(screen.getByText('status.noMovement')).toBeTruthy()
    expect(screen.queryByText('realAboveTheoretical')).toBeNull()
  })

  it('does not compare a period that has not started, even with an expense already typed', () => {
    render(<ProfitBreakdownCard data={{ ...empty, costs: { ...empty.costs, expenses_cents: 50_000 } }} isUpcoming />)

    expect(screen.queryByText('realAboveTheoretical')).toBeNull()
  })
})
