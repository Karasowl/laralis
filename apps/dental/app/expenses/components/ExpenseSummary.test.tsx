import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ExpenseStats, ExpenseWithRelations } from '@/lib/types/expenses'
import { RealTexts } from '@/tests/helpers/real-texts'
import { ExpenseSummary } from './ExpenseSummary'

// What people read is what is checked
vi.unmock('next-intl')

const expenses = [
  { id: 'e1', amount_cents: 1850000, is_recurring: true },
  { id: 'e2', amount_cents: 5, is_recurring: false },
] as ExpenseWithRelations[]
const planned = (plan: Partial<ExpenseStats['vs_fixed_costs']>) => ({
  vs_fixed_costs: { configured: true, planned: 1000000, actual: 700000, variance: -300000, variance_percentage: -30, ...plan },
}) as ExpenseStats

function show(props: Partial<ComponentProps<typeof ExpenseSummary>> = {}, locale?: 'en') {
  const { container } = render(
    <RealTexts locale={locale}>
      <ExpenseSummary expenses={expenses} listLoading={false} listFailed={false} stats={planned({})} statsLoading={false} {...props} />
    </RealTexts>
  )
  return container.textContent?.replace(/\s+/g, ' ') ?? ''
}

describe('ExpenseSummary', () => {
  it('adds up the expenses and says since when', () => {
    expect(show()).toContain('Total gastado desde tu primer registro$18,500.052 movimientos registrados')
  })

  it('says the days of the total when there are dates', () => {
    expect(show({ dates: { start_date: '2025-03-01', end_date: '2025-03-31' } }))
      .toContain('Total gastado del 1 al 31 de marzo de 2025$18,500.05')
  })

  it.each([
    [{}, '$3,000.00 menosGastaste $7,000.00 de $10,000.00 planeados.'],
    [{ actual: 1300000, variance: 300000 }, '$3,000.00 másGastaste $13,000.00 de $10,000.00 planeados.'],
    [{ actual: 1000000, variance: 0 }, 'Justo lo planeadoGastaste $10,000.00 de $10,000.00 planeados.'],
  ])('says whether it was more or less than planned: %j', (plan, text) => {
    const read = show({ stats: planned(plan) })
    expect(read).toContain(`Gastos fijos contra lo planeado${text}`)
    expect(read).not.toMatch(/%|variaci|presupuesto/i)
  })

  it('warns that the plan does not follow a filter that is not of dates', () => {
    const NOTICE = 'De toda la clínica, no solo de lo que filtraste.'
    expect(show()).not.toContain(NOTICE)
    const read = show({ isPartial: true })
    expect(read).toContain(`planeados. ${NOTICE}`)
    expect(read).toContain('Solo lo que filtraste, 2 movimientos')
  })

  it('leads to the fixed costs only when the clinic has none, not in dates without a plan', () => {
    const empty = { planned: 0, actual: 0, variance: 0, variance_percentage: null }
    expect(show({ stats: planned(empty) })).toContain('En estas fechas todavía no había nada planeado.')
    expect(screen.queryByRole('link')).toBeNull()

    expect(show({ stats: planned({ ...empty, configured: false }) }))
      .toContain('Aún no hay nada planeadoRegistra tus costos fijos, como renta y sueldos, para comparar. Agregar costos fijos')
    expect(screen.getByRole('link', { name: 'Agregar costos fijos' }).getAttribute('href')).toBe('/fixed-costs')
  })

  it('does not lead there who cannot see them', () => {
    show({ stats: planned({ configured: false, planned: 0 }), canSeeFixedCosts: false })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each([
    { state: 'loading', loading: true, failed: false },
    { state: 'failed', loading: false, failed: true },
  ])('does not say zero nor ask for a plan while it is $state', ({ loading, failed }) => {
    const read = show({ expenses: [], listLoading: loading, listFailed: failed, stats: null, statsLoading: loading })
    for (const wrong of ['$0.00', '0', 'Aún no hay nada planeado', 'Justo']) expect(read).not.toContain(wrong)
  })

  it('reads the same in English', () => {
    expect(show({}, 'en')).toContain('$3,000.00 lessYou spent $7,000.00 of the $10,000.00 planned.')
  })
})
