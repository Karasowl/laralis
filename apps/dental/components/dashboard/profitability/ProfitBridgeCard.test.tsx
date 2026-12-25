import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { ProfitBridgeCard } from './ProfitBridgeCard'

const show = ({ billed = 2_000_000, collected = billed, owed = billed - collected, expenses, missing = 0 }: {
  billed?: number
  collected?: number
  owed?: number
  expenses: number
  missing?: number
}) => render(
  <ProfitBridgeCard
    // The treatments should cost $8,000
    treatmentsProfitCents={billed - 800_000}
    profit={{
      billed_revenue_cents: billed,
      revenue_cents: collected,
      accounts_receivable_cents: owed,
      costs: { expenses_cents: expenses },
      outside_work: { missing_cents: missing },
    } as unknown as ProfitAnalysisData}
  />
)

describe('ProfitBridgeCard', () => {
  it('goes from the profit of the treatments to the real one', () => {
    show({ billed: 1_700_000, expenses: 200_000, missing: 500_000 })
    expect(screen.getByText('$9,000.00')).toBeTruthy()
    expect(screen.getByText('+$6,000.00')).toBeTruthy()
    expect(screen.getByText('$15,000.00')).toBeTruthy()
    expect(screen.queryByText('receivable')).toBeNull()
  })

  it('does not speak of a smaller difference when more was spent than calculated', () => {
    show({ expenses: 1_100_000 })
    expect(screen.getByText('otherExpenses')).toBeTruthy()
    expect(screen.getByText('-$3,000.00')).toBeTruthy()
    expect(screen.queryByText(/offsetNote/)).toBeNull()
    expect(screen.queryByText(/outsideNote/)).toBeNull()
  })

  it('explains why more work is missing than the difference says', () => {
    // $1,000 are not in the expenses, and the lab alone is missing $4,000
    show({ expenses: 700_000, missing: 400_000 })
    expect(screen.getByText('+$1,000.00')).toBeTruthy()
    expect(screen.getByText('unregisteredNote outsideNote offsetNote')).toBeTruthy()
  })

  it('leaves that note out when the difference already covers what is missing', () => {
    show({ expenses: 300_000, missing: 400_000 })
    expect(screen.getByText('unregisteredNote outsideNote')).toBeTruthy()
  })

  it('takes out what the patients still owe', () => {
    show({ expenses: 800_000, collected: 1_500_000 })
    expect(screen.getByText('receivable')).toBeTruthy()
    expect(screen.getByText('-$5,000.00')).toBeTruthy()
    expect(screen.queryByText('unrecordedPayment')).toBeNull()
  })

  it('does not call a debt what is marked as paid with less money written down', () => {
    show({ expenses: 800_000, collected: 1_875_000, owed: 15_000 })
    expect(screen.getByText('-$150.00')).toBeTruthy()
    expect(screen.getByText('unrecordedPayment')).toBeTruthy()
    expect(screen.getByText('-$1,100.00')).toBeTruthy()
  })
})
