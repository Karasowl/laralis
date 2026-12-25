import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OverviewCharts } from './OverviewCharts'
import type { PeriodRange } from './panel-period'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const asked = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address))
const show = (clinicId: string, range: PeriodRange) => render(
  <OverviewCharts
    clinicId={clinicId}
    range={range}
    granularity="week"
    onGranularityChange={() => undefined}
    serviceMetric="collected"
    onServiceMetricChange={() => undefined}
  />
)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T18:00:00Z') })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => new Response(JSON.stringify(
    address.includes('/revenue')
      ? { revenue: [{ month: '1', revenue: 90_000, expenses: 20_000 }, { month: '2', revenue: 40_000, expenses: 10_000 }] }
      : { categories: [{ name: 'Resina', value: 130_000 }] }
  ))))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('OverviewCharts', () => {
  it('draws the month that goes by until today, and says so', async () => {
    show('clinic-now', { from: '2026-12-01', to: '2026-12-31' })
    expect(await screen.findByText('untilToday')).toBeTruthy()

    const chart = asked().find((address) => address.includes('/charts/revenue'))
    expect(chart).toContain('date_from=2026-12-01&date_to=2026-12-10')
    // The dates below are the ones of those two weeks, not of the last two of December
    const { textContent } = screen.getByTestId('revenue-chart')
    expect(textContent).toMatch(/1.6\sdic/)
    expect(textContent).toMatch(/7.10\sdic/)
    // What each service collected already is until today
    expect(asked().find((address) => address.includes('/charts/categories'))).toContain('date_to=2026-12-31')
  })

  it('draws a finished month whole', async () => {
    show('clinic-before', { from: '2026-11-01', to: '2026-11-30' })
    await screen.findByTestId('revenue-chart')
    expect(asked().find((address) => address.includes('/charts/revenue'))).toContain('date_to=2026-11-30')
    expect(screen.queryByText('untilToday')).toBeNull()
  })
})
