import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { PriceCheckCard } from './PriceCheckCard'

const answer = (theoretical: number, changes: object = {}) => ({
  billed_revenue_cents: 1_200_000,
  costs: { variable_cents: 100_000, configured_fixed_cents: 300_000, depreciation_cents: 0 },
  profits: { theoretical_profit_cents: theoretical },
  ...changes,
}) as unknown as ProfitAnalysisData

it('says in words if what was done is enough', () => {
  const { rerender } = render(<PriceCheckCard data={answer(800_000)} />)
  expect(screen.getByText('enough')).toBeTruthy()
  expect(screen.queryByText('equipment')).toBeNull()

  rerender(<PriceCheckCard data={answer(-50_000)} />)
  expect(screen.getByText('short')).toBeTruthy()
})

it('says which days the costs are of', () => {
  const costs = { variable_cents: 100_000, configured_fixed_cents: 300_000, depreciation_cents: 40_000 }
  const { rerender } = render(<PriceCheckCard data={answer(760_000, { costs })} />)
  expect(screen.getByText('fixedUntilToday')).toBeTruthy()
  expect(screen.getByText('equipmentUntilToday')).toBeTruthy()

  rerender(<PriceCheckCard data={answer(760_000, { costs })} isFinished />)
  expect(screen.getByText('fixedWholePeriod')).toBeTruthy()
  expect(screen.getByText('equipmentWholePeriod')).toBeTruthy()
})

it('does not judge anything without treatments or without costs', () => {
  const { rerender } = render(<PriceCheckCard data={answer(-300_000, { billed_revenue_cents: 0 })} />)
  expect(screen.getByText('nothingBilled')).toBeTruthy()
  expect(screen.queryByText('short')).toBeNull()

  rerender(<PriceCheckCard data={answer(1_200_000, { costs: { variable_cents: 0, configured_fixed_cents: 0, depreciation_cents: 0 } })} />)
  expect(screen.getByText('noCosts')).toBeTruthy()
  expect(screen.queryByText('enough')).toBeNull()
})
