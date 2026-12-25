import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'
import type { ComparedPeriods } from '@/lib/calc/comparison'
import { KpiCards } from './KpiCards'
import type { PanelQuery } from './use-panel-query'
import type { PeriodNumbers } from './use-period-numbers'

vi.unmock('next-intl')

const answer = <T,>(data: T | null, state: Partial<PanelQuery<T>> = {}): PanelQuery<T> => ({
  data, failed: false, loading: false, refreshing: false, retry: vi.fn(), refresh: async () => true, ...state,
})
const numbers = (completed: number | null, state = {}, pending = 0) => ({
  revenue: answer(null), expenses: answer(null), patients: answer(null),
  treatments: answer(completed === null ? null : { treatments: { total: completed + pending, completed, pending } }, state),
}) as unknown as PeriodNumbers

const month = { from: '2026-12-01', to: '2026-12-31' }
const show = (comparison: ComparedPeriods | null, soFar: PeriodNumbers, previous: PeriodNumbers, total = numbers(24)) => render(
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <KpiCards
      range={month}
      numbers={total}
      comparedNumbers={{ current: soFar, previous }}
      comparison={comparison}
      period="month"
      above={answer(null)}
    />
  </NextIntlClientProvider>
)

describe('KpiCards', () => {
  const half: ComparedPeriods = {
    current: { from: '2026-12-01', to: '2026-12-24' },
    previous: { from: '2026-11-01', to: '2026-11-24' },
  }

  it('counts what was done, and says apart what is booked or was not closed', () => {
    show(half, numbers(22, {}, 3), numbers(11, {}, 40), numbers(22, {}, 5))
    expect(screen.getByText('Tratamientos hechos')).toBeTruthy()
    expect(screen.getByText('22')).toBeTruthy()
    expect(screen.getByText('5 más agendados o sin cerrar')).toBeTruthy()
    // 22 against 11: the 40 that were never closed are not in the change
    expect(screen.getByText('+100.0%')).toBeTruthy()
  })

  it('does not speak of open ones when there are none', () => {
    show(null, numbers(null), numbers(null), numbers(22))
    expect(screen.queryByText(/sin cerrar/)).toBeNull()
  })

  it('compares the days gone by, and says with which ones', () => {
    show(half, numbers(22), numbers(11))
    expect(screen.getByText('24')).toBeTruthy()
    expect(screen.getByText('+100.0%')).toBeTruthy()
    expect(screen.getByText(/^hasta hoy vs 1.24 nov$/)).toBeTruthy()
  })

  it('says that the money counts on the date of the treatment, not of the payment', () => {
    const revenue = answer({ data: { total_cents: 3_600_000 } }) as PeriodNumbers['revenue']
    show(null, numbers(null), numbers(null), { ...numbers(24), revenue })
    expect(screen.getByText('por fecha del tratamiento')).toBeTruthy()
  })

  it('compares a finished period whole', () => {
    show({ current: month, previous: { from: '2026-11-01', to: '2026-11-30' } }, numbers(24), numbers(12))
    expect(screen.getByText(/^vs 1.30 nov$/)).toBeTruthy()
  })

  it('says which days have no data', () => {
    show(half, numbers(22), numbers(0))
    expect(screen.getByText(/^Sin datos para comparar \(1.24 nov\)$/)).toBeTruthy()
  })

  it('waits for both sides before it writes a change', () => {
    show(half, numbers(null, { loading: true }), numbers(11))
    expect(screen.queryByText(/%/)).toBeNull()
  })
})
