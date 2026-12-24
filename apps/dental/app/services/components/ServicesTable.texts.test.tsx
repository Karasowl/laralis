import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import enOverrides from '@/messages/en-overrides.json'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { ServicesTable } from './ServicesTable'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const MESSAGES = { es, en: { ...en, fields: { ...en.fields, ...enOverrides.fields } } }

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

function show(locale: 'es' | 'en', size: 'phone' | 'desktop', services: Array<typeof check>) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: size === 'phone',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale] as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
      <ServicesTable services={services} loading={false} onManageSupplies={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} onApplyDiscount={vi.fn()} />
    </NextIntlClientProvider>
  )
}

describe.each([
  ['es', { one: 'servicio', many: 'servicios', minute: '1 minuto', minutes: '45 minutos' }],
  ['en', { one: 'service', many: 'services', minute: '1 minute', minutes: '45 minutes' }],
] as const)('ServicesTable in %s', (locale, texts) => {
  it('counts one service and several', () => {
    show(locale, 'desktop', [check, filling])
    screen.getByText(texts.many)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'resina' } })
    screen.getByText(texts.one)
  })

  it.each(['phone', 'desktop'] as const)('counts one minute and several on a %s', async (size) => {
    show(locale, size, [check, filling])
    screen.getByText(texts.minute)
    screen.getByText(texts.minutes)
    fireEvent.click(screen.getByRole('button', { name: /\$4\.24/ }))
    expect((await screen.findByRole('dialog')).textContent).toContain(`${texts.minute} x $4.24/min`)
  })
})
