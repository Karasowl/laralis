import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { ProfitBridgeCard } from './ProfitBridgeCard'

const answer = (collected: number, expenses: number, missing = 0) => ({
  revenue_cents: collected,
  billed_revenue_cents: 3_000_000,
  costs: { expenses_cents: expenses },
  outside_work: { missing_cents: missing },
}) as unknown as ProfitAnalysisData

it('goes from the profit of the treatments to the real one', () => {
  render(<ProfitBridgeCard treatmentsProfitCents={900_000} profit={answer(3_000_000, 1_000_000, 800_000)} />)

  expect(screen.getByText('$9,000.00')).toBeTruthy()
  expect(screen.getByText('+$11,000.00')).toBeTruthy()
  expect(screen.getByText(/outsideNote$/)).toBeTruthy()
  expect(screen.getByText('$20,000.00')).toBeTruthy()
  expect(screen.queryByText('receivable')).toBeNull()
})

it('says the same missing amount as the summary, even when other expenses hide part of it', () => {
  render(<ProfitBridgeCard treatmentsProfitCents={900_000} profit={answer(3_000_000, 1_000_000, 1_200_000)} />)

  expect(screen.getByText('+$11,000.00')).toBeTruthy()
  expect(screen.getByText(/outsideNote offsetNote$/)).toBeTruthy()
})

it('takes away the other expenses and what is still to be collected', () => {
  render(<ProfitBridgeCard treatmentsProfitCents={1_500_000} profit={answer(2_600_000, 2_000_000)} />)

  expect(screen.getByText('otherExpenses')).toBeTruthy()
  expect(screen.getByText('-$5,000.00')).toBeTruthy()
  expect(screen.getByText('-$4,000.00')).toBeTruthy()
  expect(screen.getByText('$6,000.00')).toBeTruthy()
})

it('has nothing to explain when both are the same', () => {
  const { container } = render(<ProfitBridgeCard treatmentsProfitCents={2_000_000} profit={answer(3_000_000, 1_000_000)} />)
  expect(container.innerHTML).toBe('')
})
