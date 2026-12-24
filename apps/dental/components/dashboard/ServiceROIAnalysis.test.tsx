import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { buildRoiAnalysis, type RoiTreatmentRow } from '@/lib/calc/service-roi'
import messages from '@/messages/es.json'
import { ServiceROIAnalysis } from './ServiceROIAnalysis'

vi.unmock('next-intl')
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const sold = (name: string, count: number, priceCents: number): RoiTreatmentRow[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${name}-${index}`,
    service_id: name,
    services: { id: name, name },
    price_cents: priceCents,
    fixed_cost_per_minute_cents: 0,
    variable_cost_cents: 10_000,
    minutes: 30,
    treatment_date: '2026-12-10',
    status: 'completed',
  }))

const show = (rows: RoiTreatmentRow[]) => render(
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages}>
    <ServiceROIAnalysis data={buildRoiAnalysis(rows, '2026-12-01', '2026-12-31')} />
  </NextIntlClientProvider>
)

const open = (tab: string) => {
  fireEvent.mouseDown(screen.getByRole('tab', { name: tab }), { button: 0 })
  return within(screen.getByRole('tabpanel'))
}
const itemOf = (panel: ReturnType<typeof open>, service: string) =>
  panel.getByText(service).closest('li')?.textContent ?? ''

describe('ServiceROIAnalysis', () => {
  it('says that there is little data about a service with fewer than five sales, the same in every list', () => {
    show([...sold('Limpieza', 13, 150_000), ...sold('Resina', 5, 250_000), ...sold('Endodoncia', 1, 650_000)])

    const total = open('Ganancia Total')
    expect(itemOf(total, 'Limpieza')).toContain('Volumen')
    expect(itemOf(total, 'Resina')).toContain('Estrella')
    expect(itemOf(total, 'Endodoncia')).toContain('Pocos datos')

    const unit = open('Por Tratamiento')
    expect(itemOf(unit, 'Endodoncia')).toContain('Pocos datos')
    expect(itemOf(unit, 'Resina')).not.toContain('Pocos datos')
    expect(unit.queryByText('Bajo volumen')).toBeNull()

    const matrix = open('Matriz')
    expect(matrix.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Estrellas', 'Volumen', 'Pocos datos'])
    expect(matrix.getByText(/Menos de 5 tratamientos/)).toBeTruthy()
    expect(itemOf(matrix, 'Endodoncia')).toBe('Endodoncia1 tratamiento • $6,400.00')
  })

  it('does not recommend anything about a service with little data, and says how many there are', () => {
    show([...sold('Limpieza', 13, 150_000), ...sold('Resina', 5, 250_000), ...sold('Endodoncia', 1, 650_000)])

    const opportunities = open('Oportunidades')
    expect(opportunities.queryByText('Endodoncia')).toBeNull()
    expect(opportunities.getByText(/1 servicio no aparece aquí porque tiene menos de 5 tratamientos/)).toBeTruthy()
    expect(opportunities.getByText(/no hay servicios que convenga promover/)).toBeTruthy()
  })

  it('does not say that there is nothing to promote when it could not look at any service', () => {
    show([...sold('Limpieza', 2, 5_000), ...sold('Endodoncia', 1, 650_000)])

    const opportunities = open('Oportunidades')
    expect(opportunities.getByText(/2 servicios no aparecen aquí/)).toBeTruthy()
    expect(opportunities.queryByText(/no hay servicios que convenga promover/)).toBeNull()
    expect(opportunities.queryByText('Limpieza')).toBeNull()
  })

  it('says nothing about little data when every service has enough sales', () => {
    show([...sold('Limpieza', 13, 150_000), ...sold('Resina', 5, 250_000)])

    expect(open('Ganancia Total').queryByText('Pocos datos')).toBeNull()
    expect(open('Oportunidades').queryByText(/no aparece/)).toBeNull()
  })
})
