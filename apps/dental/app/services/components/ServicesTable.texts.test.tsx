import { fireEvent, render, screen } from '@testing-library/react'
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
    expect((await screen.findByRole('dialog')).textContent).toContain(`${texts.minute} x $4.24/min`)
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
