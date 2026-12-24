import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CategoryVariance, PlannedVsActualData } from '@/hooks/use-planned-vs-actual'
import { PlannedVsActualCard } from './PlannedVsActualCard'

const row = (category: string, planned: number, actual: number) => ({
  category,
  planned_cents: planned,
  actual_cents: actual,
  variance_cents: actual - planned,
  variance_pct: null,
}) as CategoryVariance

const answer = (rows: CategoryVariance[]) => ({
  total_planned_cents: rows.reduce((sum, item) => sum + item.planned_cents, 0),
  total_actual_cents: rows.reduce((sum, item) => sum + item.actual_cents, 0),
  total_variance_cents: rows.reduce((sum, item) => sum + item.variance_cents, 0),
  total_variance_pct: null,
  category_breakdown: rows,
}) as PlannedVsActualData

describe('PlannedVsActualCard', () => {
  it('writes the difference of each category, with its sign, next to the two amounts', () => {
    render(
      <PlannedVsActualCard
        data={answer([row('Renta', 1_500_000, 1_620_000), row('Laboratorio', 500_000, 320_000), row('Seguros', 90_000, 90_000)])}
        isFinished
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
    const data = { ...answer([row('Renta', 1_500_000, 0)]), total_variance_pct: -100 }
    const { rerender } = render(<PlannedVsActualCard data={data} isFinished={false} />)
    expect(screen.getByText('periodOpen')).toBeTruthy()
    expect(screen.getByText('-100.0%')).toBeTruthy()

    rerender(<PlannedVsActualCard data={data} isFinished={false} isUpcoming />)
    expect(screen.getByText('periodUpcoming')).toBeTruthy()
    expect(screen.queryByText('periodOpen')).toBeNull()
    expect(screen.queryByText('periodOpenHint')).toBeNull()
    expect(screen.queryByText('-100.0%')).toBeNull()
  })

  it('uses the names of the app for its own categories, and what the clinic typed for the rest', () => {
    render(<PlannedVsActualCard data={answer([row('Renta', 0, 100), row('Equipos', 0, 200), row('Fotocopias', 0, 300)])} isFinished />)
    expect(screen.getByText('dashboard.plannedVsActual.categories.rent')).toBeTruthy()
    expect(screen.getByText('expenses.categories.equipos')).toBeTruthy()
    expect(screen.getByText('Fotocopias')).toBeTruthy()
  })
})
