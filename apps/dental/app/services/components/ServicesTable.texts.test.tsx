import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import enOverrides from '@/messages/en-overrides.json'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { BulkDiscountModal } from './BulkDiscountModal'
import { ServicesTable } from './ServicesTable'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const MESSAGES = { es, en: { ...en, fields: { ...en.fields, ...enOverrides.fields } } }

// The ones that every clinic has, as they are stored
const SHARED = ['Preventivo', 'Restaurativo', 'Endodoncia', 'Cirugía', 'Estética', 'Ortodoncia', 'Prótesis', 'Periodoncia', 'Diagnóstico', 'Emergencia', 'Otros']
const code = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const categories = [
  ...SHARED.map((name) => ({ id: `id-${code(name)}`, name: code(name), display_name: name, is_system: true, clinic_id: null })),
  { id: 'own', name: 'cirugia_laser', display_name: 'Cirugía láser', is_system: false, clinic_id: 'norte' },
]

const service = (name: string, est_minutes: number) => ({
  id: name,
  name,
  category: 'otros',
  est_minutes,
  price_cents: 90000,
  fixed_cost_cents: est_minutes * 424,
  total_cost_cents: est_minutes * 424,
})
const check = service('Revisión', 1)
const filling = service('Resina', 45)

const renderIn = (locale: 'es' | 'en', screenPart: ReactElement) =>
  render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale] as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
      {screenPart}
    </NextIntlClientProvider>
  )

function show(locale: 'es' | 'en', size: 'phone' | 'desktop', services = [check, filling]) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: size === 'phone',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  renderIn(
    locale,
    <ServicesTable
      services={services}
      categories={categories}
      loading={false}
      onManageSupplies={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onApplyDiscount={vi.fn()}
    />
  )
}

describe.each([
  ['es', { one: 'servicio', many: 'servicios', minute: '1 minuto', minutes: '45 minutos', shared: SHARED }],
  [
    'en',
    {
      one: 'service',
      many: 'services',
      minute: '1 minute',
      minutes: '45 minutes',
      shared: ['Preventive', 'Restorative', 'Endodontics', 'Surgery', 'Cosmetic', 'Orthodontics', 'Prosthetics', 'Periodontics', 'Diagnostic', 'Emergency', 'Other'],
    },
  ],
] as const)('ServicesTable in %s', (locale, texts) => {
  it('counts one service and several', () => {
    show(locale, 'desktop')
    screen.getByText(texts.many)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'resina' } })
    screen.getByText(texts.one)
  })

  it.each(['phone', 'desktop'] as const)('counts one minute and several on a %s', async (size) => {
    show(locale, size)
    screen.getByText(texts.minute)
    screen.getByText(texts.minutes)
    fireEvent.click(screen.getByRole('button', { name: /\$4\.24/ }))
    expect((await screen.findByRole('dialog')).textContent).toContain(`$4.24 x ${texts.minute}`)
  })

  it.each(['phone', 'desktop'] as const)('names on a %s the categories that come with Laralis, and leaves the ones of the clinic', (size) => {
    // Each service keeps something else of its category: its name, its code or its id
    const stored = SHARED.map((name, index) => [name, code(name), `id-${code(name)}`][index % 3])
    show(locale, size, [...stored, 'Cirugía láser'].map((category, index) => ({ ...service(`S${index}`, 30), category })))
    for (const name of [...texts.shared, 'Cirugía láser']) expect(screen.getAllByText(name)).toHaveLength(1)

    // The filter goes before the table, whose header may be a button with the same name
    fireEvent.click(screen.getAllByRole('button', { name: MESSAGES[locale].services.filters.category })[0])
    const options = Array.from(screen.getByRole('dialog').querySelectorAll('button'), (option) => option.textContent)
    expect(options).toEqual([...texts.shared, 'Cirugía láser'].sort((a, b) => a.localeCompare(b)))
  })
})

describe.each([
  [
    'es',
    ['1 servicio', 'Volverá a su precio normal'],
    ['2 servicios', 'Volverán a su precio normal'],
    ['Cambiará el precio de 2 servicios', '1 ya tiene el descuento general. El nuevo lo reemplaza.', '1 servicio tiene su propio descuento y lo conserva.'],
  ],
  [
    'en',
    ['1 service ', 'It will go back to its regular price'],
    ['2 services', 'They will go back to their regular price'],
    ['The price of 2 services will change', '1 already has the general discount. The new one replaces it.', '1 service has its own discount and keeps it.'],
  ],
] as const)('the discount for all the services in %s', (locale, one, several, applied) => {
  const own = (row: typeof check) => ({ ...row, discount_type: 'percentage', discount_value: 10 })
  const show = (services: React.ComponentProps<typeof BulkDiscountModal>['services']) => {
    // The browser of the tests does not have it
    Element.prototype.scrollIntoView = vi.fn()
    renderIn(locale, <BulkDiscountModal open services={services} onOpenChange={vi.fn()} onApply={vi.fn()} />)
    return screen.getByRole('dialog')
  }

  it.each([[one], [several]])('says when it takes them off %s', (sentences) => {
    const dialog = show([check, filling].slice(0, sentences === one ? 1 : 2).map(own))
    fireEvent.change(dialog.querySelector('select')!, { target: { value: 'none' } })
    for (const sentence of sentences) expect(dialog.textContent).toContain(sentence)
  })

  it('says which ones change and which ones keep theirs', () => {
    const dialog = show([check, { ...own(filling), discount_is_general: true }, own({ ...check, id: 'own' })])
    for (const sentence of applied) expect(dialog.textContent).toContain(sentence)
  })
})

describe.each(['phone', 'desktop'] as const)('the money of a service in plain words on a %s', (size) => {
  const cleaning = {
    id: 's1', name: 'Limpieza', category: 'otros', est_minutes: 45, margin_pct: 60, original_price_cents: 65000, price_cents: 65000,
    discount_type: 'none', discount_value: 0, fixed_cost_cents: 19080, variable_cost_cents: 760, total_cost_cents: 19840,
    service_supplies: [{ supply_id: 'gloves' }],
  }
  const list = (change: object) => show('es', size, [{ ...cleaning, ...change }])
  const read = async (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name }))
    return (await screen.findByRole('dialog')).textContent
  }

  it('says without opening anything how much is left, and warns when it is little or nothing', () => {
    list({})
    screen.getByText('Te quedan $451.60')
    cleanup()
    list({ price_cents: 21000, original_price_cents: 21000 })
    expect(screen.getByText('Te queda poco: $11.60').closest('[class*="text-amber-700"]')).not.toBeNull()
    cleanup()
    list({ price_cents: 10000, original_price_cents: 10000 })
    expect(screen.getByText('Pierdes $98.40').closest('[class*="text-red-700"]')).not.toBeNull()
  })

  it('has one percentage, and the saved one only when it is another, with the reason', async () => {
    list({ margin_pct: 227.62 })
    const same = await read(/^Precio: /)
    expect(same).toContain('Ganancia sobre el costo:227.6%')
    expect(same).not.toContain('Porcentaje que guardaste')
    cleanup()
    list({})
    const other = await read(/^Precio: /)
    expect(other).toContain('Porcentaje que guardaste:60%')
    expect(other).toContain('No coinciden cuando cambian tus costos, cuando hay descuento o porque el precio se redondea.')
  })

  it('says how much to charge when the cost of a service that already existed went up', async () => {
    list({ total_cost_cents: 45000 })
    screen.getByText('Te quedan $200.00')
    expect(await read(/^Precio: /)).toContain('Para volver a ganar 60% sobre el costo, cobra $700.00.')
  })

  it('says what is low, and how much to charge', async () => {
    list({ price_cents: 21000, original_price_cents: 21000 })
    const text = await read(/^Precio: /)
    expect(text).toContain('Te queda menos del 10% de lo que te cuesta. Si sube un insumo, puedes perder dinero.')
    expect(text).toContain('cobra $300.00.')
  })

  it('does not call $0.00 a price that nobody wrote, nor supplies that nobody added', async () => {
    list({ price_cents: null, original_price_cents: null, service_supplies: [] })
    const text = await read(/^Precio: Sin precio$/)
    expect(text).not.toContain('%')
    expect(screen.queryByText(/Te quedan|Pierdes/)).toBeNull()
    cleanup()
    list({ service_supplies: [] })
    const cost = await read(/^Lo que te cuesta: /)
    expect(cost).toContain('Insumos:sin agregar')
    expect(cost).toContain('agrégalos en Gestionar Insumos')
    expect(cost).not.toMatch(/costo (base|total|fijo|variable)/i)
  })
})
