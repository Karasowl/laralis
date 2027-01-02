import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { buildRoiAnalysis, type RoiTreatmentRow } from '@/lib/calc/service-roi'
import messages from '@/messages/es.json'
import { ServiceROIAnalysis } from './ServiceROIAnalysis'

vi.unmock('next-intl')
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

// Each one costs $100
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
    expect(itemOf(total, 'Limpieza')).toContain('Deja poco, se hace mucho')
    expect(itemOf(total, 'Resina')).toContain('Deja mucho y se hace mucho')
    expect(itemOf(total, 'Endodoncia')).toContain('Pocos datos')

    const unit = open('Por Tratamiento')
    expect(itemOf(unit, 'Endodoncia')).toContain('Pocos datos')
    expect(itemOf(unit, 'Resina')).not.toContain('Pocos datos')

    const matrix = open('Por grupos')
    expect(matrix.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Dejan mucho y se hacen mucho', 'Dejan poco y se hacen mucho', 'Pocos datos',
    ])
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

  it('warns only about the service that loses money, although it is the one that is done the most', () => {
    show([...sold('Consulta', 20, 6_000), ...sold('Resina', 9, 250_000), ...sold('Corona', 5, 400_000), ...sold('Sellador', 5, 11_000)])

    const opportunities = open('Oportunidades')
    const groupOf = (service: string) => opportunities.getByText(service).closest('section') as HTMLElement
    expect(within(groupOf('Consulta')).getByRole('heading').textContent).toBe('Servicios que pierden dinero')
    expect(groupOf('Consulta').textContent).toContain('Ganancia calculada por tratamiento: -$40.00')
    expect(groupOf('Consulta').textContent).toContain('Ganancia sobre el costo: -40')
    expect(groupOf('Consulta').textContent).not.toContain('Sellador')

    // It earns $10 each time: another look, without the alarm
    const neutral = groupOf('Sellador')
    expect(neutral.textContent).toContain('Deja menos y se hace menos que tus otros servicios. No está perdiendo dinero.')
    expect(neutral.innerHTML).not.toMatch(/-red-/)
    expect(neutral.textContent).not.toContain('Revisar precio')

    expect(itemOf(open('Ganancia Total'), 'Consulta')).toContain('Pierde dinero')
    expect(open('Por grupos').getByText('Te cuesta más hacerlos que lo que cobras.')).toBeTruthy()
  })

  it('says in one line what doing twice as many of a good service would leave in the year', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T18:00:00Z') })
    show([...sold('Limpieza', 13, 50_000), ...sold('Corona', 5, 410_000), ...sold('Resina', 9, 90_000)])
    const corona = open('Oportunidades').getByText('Corona').parentElement?.textContent
    vi.useRealTimers()

    // $4,000 each, five in the 31 days of December: $20,000 x 365 / 31
    expect(corona).toContain('Ganancia calculada: $20,000.00 (5 tratamientos)')
    expect(corona).toContain('Si hicieras el doble todo el año: +$235,483.87')
  })

  it('uses no names of a marketing board', () => {
    const { container } = show([...sold('Limpieza', 13, 50_000), ...sold('Corona', 5, 410_000), ...sold('Resina', 9, 90_000)])
    let text = container.textContent
    for (const tab of ['Por Tratamiento', 'Por grupos', 'Oportunidades']) {
      open(tab)
      text += container.textContent ?? ''
    }
    expect(text).toMatch(/Tratamientos hechos27sin contar los reembolsados/)
    expect(text).not.toMatch(/ROI|Joya|Estrella|Volumen|Matriz/)
  })

  it('says nothing about little data when every service has enough sales', () => {
    show([...sold('Limpieza', 13, 150_000), ...sold('Resina', 5, 250_000)])

    expect(open('Ganancia Total').queryByText('Pocos datos')).toBeNull()
    expect(open('Oportunidades').queryByText(/no aparece/)).toBeNull()
  })
})

describe('profitability by family', () => {
  it('switches between a family and its separate services, retaining archived amounts and the open tab', () => {
    const resin = (name: string, count: number, price: number, active = true) =>
      sold(name, count, price).map((item) => ({
        ...item, services: { id: name, name, family_name: 'Resinas', is_active: active },
      }))
    show([...resin('Original', 2, 50000, false), ...resin('Nivel 1', 1, 90000), ...sold('Limpieza', 1, 20000)])
    const total = open('Ganancia Total')
    expect(screen.getByRole('button', { name: 'Por servicio' }).getAttribute('aria-pressed')).toBe('true')
    expect(itemOf(total, 'Original')).toContain('Archivado')
    expect(itemOf(total, 'Original')).toContain('$800.00')

    fireEvent.click(screen.getByRole('button', { name: 'Por familia' }))
    const family = total.getByRole('heading', { name: 'Resinas' }).closest('li') as HTMLElement
    expect(family.textContent).toContain('3 tratamientos')
    expect(family.textContent).toContain('Facturado$1,900.00Costo$300.00')
    expect(family.textContent).toContain('$1,600.00')
    expect(itemOf(total, 'Limpieza')).toContain('Sin familia')
    const expand = within(family).getByText('Ver 2 servicios')
    fireEvent.click(expand)
    expect(expand.closest('details')?.open).toBe(true)
    expect(itemOf(total, 'Original')).toContain('Archivado')
    expect(itemOf(total, 'Original')).toContain('Ganancia$800.00')
    expect(itemOf(total, 'Nivel 1')).toContain('Facturado$900.00Costo$100.00Ganancia$800.00')
    fireEvent.click(expand)
    expect(expand.closest('details')?.open).toBe(false)

    const unit = open('Por Tratamiento')
    expect(itemOf(unit, 'Resinas')).toContain('$533.33')
    fireEvent.click(screen.getByRole('button', { name: 'Por servicio' }))
    expect(itemOf(unit, 'Original')).toContain('$400.00')
    expect(unit.queryByText('Ver 2 servicios')).toBeNull()
  })
})
