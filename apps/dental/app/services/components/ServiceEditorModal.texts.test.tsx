import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'
import { ServiceEditorModal } from './ServiceEditorModal'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')
vi.mock('@/components/ui/category-select', () => ({ CategorySelect: () => null }))

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

const supplies = [
  { id: 'gloves', name: 'Guantes', price_cents: 19000, portions: 25, cost_per_portion_cents: 760 },
  { id: 'resin', name: 'Resina', price_cents: 65000, portions: 0, cost_per_portion_cents: 0 },
]
const service = {
  id: 's1', name: 'Limpieza', category: 'otros', est_minutes: 45, original_price_cents: 65000, price_cents: 58500,
  discount_type: 'percentage' as const, discount_value: 10, service_supplies: [{ supply_id: 'gloves', qty: 1 }],
}

function open(props: Partial<React.ComponentProps<typeof ServiceEditorModal>> = {}) {
  const onSave = vi.fn(async () => true)
  render(
    <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
      <ServiceEditorModal
        service={null}
        clinicSupplies={{ supplies, loading: false, loadFailed: false, retry: vi.fn() }}
        categories={[]}
        costPerMinuteCents={424}
        canSetPrices
        canCompleteCosts
        onClose={vi.fn()}
        onSave={onSave}
        {...props}
      />
    </NextIntlClientProvider>
  )
  const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  return { onSave, type, text: () => screen.getByRole('dialog').textContent }
}

describe('the form of a service, with its real texts', () => {
  it('says that Laralis proposed the percentage, and how much is left of the price', () => {
    const { type, text } = open()
    screen.getByText('Laralis propone 40%. Pon el tuyo.')
    // 45 minutes at $4.24 are $190.80, and 40% more is $267.12
    type(/^Duración/, '45')
    screen.getByText('Si cobras $250.00 te quedan $59.20, ya pagados los insumos y el tiempo del consultorio.')
    type('Precio Deseado', '100')
    screen.getByText('Si cobras $100.00 pierdes $90.80. Este servicio te cuesta $190.80.')
    expect(text()).not.toMatch(/recargo|receta|utilidad|costo (base|total|fijo|variable)/i)
  })

  it('works out the discount with the real numbers, and does not say that Laralis proposed what the clinic saved', () => {
    open({ service })
    screen.getByText('Con el descuento de 10%, el paciente paga $585.00 y te queda 194.9% sobre el costo.')
    expect(screen.queryByText(/Laralis propone/)).toBeNull()
  })

  it('stores nothing when the price was changed and put back', async () => {
    const { onSave, type } = open({ service })
    type('Precio antes del descuento', '700')
    screen.getByText(/el paciente paga \$630\.00/)
    type('Precio antes del descuento', '650.00')
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar' })[0])
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({}, expect.any(String)))
  })

  it('does not count as profit the time of a clinic that has not said what it costs, and leads to where it is said', () => {
    const { type } = open({ costPerMinuteCents: 0 })
    type('Precio Deseado', '500')
    screen.getByText('Si cobras $500.00 te quedan $500.00, ya pagados los insumos. Falta restar el tiempo del consultorio.')
    const links = ['Tiempo', 'Costos fijos'].map((name) => screen.getByRole('link', { name }))
    expect(links.map((link) => [link.getAttribute('href'), link.getAttribute('target')])).toEqual([['/time', '_blank'], ['/fixed-costs', '_blank']])
    cleanup()
    open({ costPerMinuteCents: 0, canCompleteCosts: false })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('never says a price that the person cannot change is a proposal to change', () => {
    open({ canSetPrices: false, service })
    expect((screen.getByLabelText('Precio antes del descuento') as HTMLInputElement).readOnly).toBe(true)
    expect(screen.queryByText(/Laralis propone/)).toBeNull()
  })
})
