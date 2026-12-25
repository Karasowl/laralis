import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'
import { newPatientGrowth } from '@/lib/calc/acquisition-trend'
import { AcquisitionTrendsChart } from './AcquisitionTrendsChart'
import { buildAcquisitionView } from './marketing-view'

vi.unmock('next-intl')
// There is no screen to measure here, so the chart gets its size by hand
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const may = { from: '2026-05-01', to: '2026-05-31' }
const firstDaysOfMay = (patients: number[]) => buildAcquisitionView(
  patients.map((count, index) => ({ month: `d${index + 1}`, patients: count })),
  { from: '2026-05-01', to: '2026-05-05' },
  { locale: 'es', now: new Date(2026, 4, 5, 12) }
)
const repeat = (day: string, times: number) => Array.from({ length: times }, () => day)

const renderChart = (props: Partial<Parameters<typeof AcquisitionTrendsChart>[0]>) => render(
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <AcquisitionTrendsChart view={firstDaysOfMay([1, 0, 2, 1, 0])} growth={null} {...props} />
  </NextIntlClientProvider>
)
const growthTile = () => screen.getByText('Contra las fechas anteriores', { selector: 'dt' }).parentElement!.textContent

describe('AcquisitionTrendsChart', () => {
  it('says what the dashed line of the average is', () => {
    renderChart({})
    expect(screen.getByText('Promedio')).toBeTruthy()
  })

  it('draws the average even when it is over every point, as in a period with half weeks', () => {
    const { container } = renderChart({ view: { ...firstDaysOfMay([8, 8, 8, 8, 8]), average: 9.2 } })
    expect(container.querySelector('.recharts-reference-line line')).toBeTruthy()
  })

  it('names no line when nobody new came, there is none to name', () => {
    renderChart({ view: firstDaysOfMay([0, 0, 0, 0, 0]) })
    expect(screen.queryByText('Promedio')).toBeNull()
  })

  it('says with which days it compares the growth', () => {
    const visits = [...repeat('2026-04-02', 4), ...repeat('2026-04-20', 5), ...repeat('2026-05-03', 6)]
    const { unmount } = renderChart({ growth: newPatientGrowth(visits, may, '2026-05-05'), isOpen: true })
    expect(growthTile()).toContain('+50.0%hasta hoy vs 1–5 abr')
    expect(screen.getByText('Llegaron 50% más pacientes nuevos que en las fechas anteriores.')).toBeTruthy()
    unmount()

    renderChart({ growth: newPatientGrowth(visits, may, '2026-06-10') })
    expect(growthTile()).toContain('-33.3%vs 1–30 abr')
    expect(screen.getByText('Llegaron menos pacientes nuevos que en las fechas anteriores.')).toBeTruthy()
  })

  it('gives no growth without a period before, nor says if they go up', () => {
    renderChart({ growth: null })
    expect(growthTile()).toMatch(/Sin datos$/)
    expect(screen.queryByText(/^Llegaron/)).toBeNull()
  })
})
