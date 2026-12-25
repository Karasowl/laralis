import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CategoryVariance, PlannedVsActualData } from '@/hooks/use-planned-vs-actual'
import { PlannedVsActualCard } from './PlannedVsActualCard'

const range = { from: '2026-10-01', to: '2026-10-31' }
const row = (category: string, planned: number, actual: number) => ({
  category,
  planned_cents: planned,
  actual_cents: actual,
  variance_cents: actual - planned,
  variance_pct: null,
}) as CategoryVariance

const answer = (rows: CategoryVariance[], coverage: PlannedVsActualData['coverage'] = 'whole') => ({
  total_planned_cents: rows.reduce((sum, item) => sum + item.planned_cents, 0),
  total_actual_cents: rows.reduce((sum, item) => sum + item.actual_cents, 0),
  total_variance_cents: rows.reduce((sum, item) => sum + item.variance_cents, 0),
  total_variance_pct: null,
  category_breakdown: rows,
  planned_months: 1,
  coverage,
}) as PlannedVsActualData

describe('PlannedVsActualCard', () => {
  it('writes the difference of each category, with its sign, next to the two amounts', () => {
    render(
      <PlannedVsActualCard
        range={range}
        data={answer([row('Renta', 1_500_000, 1_620_000), row('Laboratorio', 500_000, 320_000), row('Seguros', 90_000, 90_000)])}
      />
    )
    const [rent, lab, insurance] = screen.getAllByRole('listitem').map((item) => within(item))

    expect(rent.getByText('+$1,200.00')).toBeTruthy()
    expect(rent.getByText('$15,000.00')).toBeTruthy()
    expect(rent.getByText('$16,200.00')).toBeTruthy()
    expect(lab.getByText('-$1,800.00')).toBeTruthy()
    expect(insurance.getByText('$0.00')).toBeTruthy()
  })

  it('does not read a period that has not started as one in progress', () => {
    const data = { ...answer([row('Renta', 1_500_000, 0)], 'open'), total_variance_pct: -100 }
    const { rerender } = render(<PlannedVsActualCard range={range} data={data} />)
    expect(screen.getByText('periodOpen')).toBeTruthy()
    expect(screen.getByText('-100.0%')).toBeTruthy()

    rerender(<PlannedVsActualCard range={range} data={data} isUpcoming />)
    expect(screen.getByText('periodUpcoming')).toBeTruthy()
    expect(screen.queryByText('periodOpen')).toBeNull()
    expect(screen.queryByText('periodOpenHint')).toBeNull()
    expect(screen.queryByText('-100.0%')).toBeNull()
  })

  it('does not call a saving what a few days left of the plan of the month', () => {
    const rows = [row('Renta', 1_500_000, 0)]
    const { rerender } = render(<PlannedVsActualCard range={range} data={answer(rows, 'partial')} />)
    expect(screen.getByText('partialMonth')).toBeTruthy()
    expect(screen.getByText('partialMonthHint')).toBeTruthy()
    expect(screen.queryByText('underBudget')).toBeNull()

    rerender(<PlannedVsActualCard range={range} data={answer(rows, 'whole')} />)
    expect(screen.getByText('underBudget')).toBeTruthy()
    // What a few days spent over the plan of the whole month is an excess
    rerender(<PlannedVsActualCard range={range} data={answer([row('Renta', 1_500_000, 1_600_000)], 'partial')} />)
    expect(screen.getByText('overBudget')).toBeTruthy()
  })

  it('takes to the expenses of those dates when a payment may be missing', () => {
    const rows = [row('Renta', 1_500_000, 900_000)]
    const { container, rerender } = render(<PlannedVsActualCard range={range} data={answer(rows)} canOpenExpenses />)
    expect(screen.getByRole('link', { name: 'seeExpenses' }).getAttribute('href')).toBe('/expenses?from=2026-10-01&to=2026-10-31')
    // Less than planned is not good news
    expect(container.innerHTML).not.toMatch(/emerald|green/)

    // Nobody is sent to a screen that they can not open, nor from a month that still goes by
    rerender(<PlannedVsActualCard range={range} data={answer(rows)} />)
    expect(screen.queryByRole('link')).toBeNull()
    rerender(<PlannedVsActualCard range={range} data={answer(rows, 'open')} canOpenExpenses />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('calls the light and the water by their name, whatever the route calls them', () => {
    render(<PlannedVsActualCard range={range} data={answer([row('Servicios', 0, 100), row('Luz, agua e internet', 0, 200)])} />)
    expect(screen.getAllByText('dashboard.plannedVsActual.categories.utilities')).toHaveLength(2)
  })

  it('uses the names of the app for its own categories, and what the clinic typed for the rest', () => {
    render(<PlannedVsActualCard range={range} data={answer([row('Renta', 0, 100), row('Equipos', 0, 200), row('Fotocopias', 0, 300)])} />)
    expect(screen.getByText('dashboard.plannedVsActual.categories.rent')).toBeTruthy()
    expect(screen.getByText('expenses.categories.equipos')).toBeTruthy()
    expect(screen.getByText('Fotocopias')).toBeTruthy()
  })
})
