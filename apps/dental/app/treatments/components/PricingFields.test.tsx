import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { emptyTreatmentForm, type TreatmentFormData } from '../treatment-form-values'
import { PendingBalanceFields, PriceFields } from './PricingFields'

// The shared setup only gives back the key, and what matters here is the amount that is read
vi.unmock('next-intl')

interface FieldsProps {
  values: Partial<TreatmentFormData>
  error?: string
  costCents?: number
}

function Fields({ values, error, costCents = 30050 }: FieldsProps) {
  const form = useForm<TreatmentFormData>({
    defaultValues: { ...emptyTreatmentForm('2026-03-10'), sale_price: 850.75, pending_balance: 552.25, ...values },
  })
  return (
    <>
      <button onClick={() => form.setValue('quantity', 3)}>three</button>
      <PriceFields form={form} errorText={() => error} costCents={costCents} disabled={false} />
      <PendingBalanceFields form={form} errorText={() => error} />
    </>
  )
}

const show = (props: FieldsProps, locale: 'es' | 'en' = 'es') => render(
  <NextIntlClientProvider locale={locale} messages={(locale === 'es' ? es : en) as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    <Fields {...props} />
  </NextIntlClientProvider>
)
const helps = () => ['sale_price', 'pending_balance'].map((name) => document.getElementById(`treatment-${name}-help`)?.textContent)
const usual = [es.treatments.sale_price_helper, es.treatments.pendingBalance.helperText]

// Each one is saved with the whole amount: who typed what was owed for the three ended up owing three times that
describe('the price and the balance of several treatments that are the same', () => {
  it('say what they add up to before saving', () => {
    show({ values: { quantity: 3 } })
    expect(helps()).toEqual([
      'Es el precio de cada uno. Los 3 suman $2,552.25.',
      'Es lo que debe de cada uno. Por los 3 debe $1,656.75.',
    ])
  })

  it('say it in English too', () => {
    show({ values: { quantity: 3 } }, 'en')
    expect(helps()).toEqual([
      'This is the price of each one. The 3 of them add up to $2,552.25.',
      'This is what they owe for each one. For all 3 they owe $1,656.75.',
    ])
  })

  it('have the help of always when it is only one, or an old one that is being changed', () => {
    const { unmount } = show({ values: { quantity: 1 } })
    expect(helps()).toEqual(usual)
    unmount()

    show({ values: { quantity: undefined } })
    expect(helps()).toEqual(usual)
  })

  it('follow what is typed', () => {
    show({ values: { quantity: 1 } })
    fireEvent.click(screen.getByText('three'))
    fireEvent.change(document.getElementById('treatment-sale_price')!, { target: { value: '100.10' } })
    expect(helps()).toEqual([
      'Es el precio de cada uno. Los 3 suman $300.30.',
      'Es lo que debe de cada uno. Por los 3 debe $1,656.75.',
    ])

    // Erased to type another one, there is nothing to add up yet
    fireEvent.change(document.getElementById('treatment-pending_balance')!, { target: { value: '' } })
    expect(helps()[1]).toBe(usual[1])
  })

  it('leave their place to what is wrong', () => {
    show({ values: { quantity: 3 }, error: 'wrong' })
    expect(helps()).toEqual(['wrong', 'wrong'])
  })
})

describe('what is earned over the cost', () => {
  const box = () => document.getElementById('treatment-margin_pct') as HTMLInputElement

  it('says with their own cost what a hundred per cent is', () => {
    show({ values: { service_id: 's1' } })
    expect(screen.getByText('Hacerlo te cuesta $300.50. Con 100% cobras el doble.')).toBeDefined()
  })

  it('is empty before choosing a service, so nobody has to wonder who wrote it', () => {
    show({ values: {}, costCents: 0 })
    expect(box().value).toBe('')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says that the service has no cost, and where to write it', () => {
    show({ values: { service_id: 's1' }, costCents: 0 })
    expect(box().value).toBe('')
    expect(screen.getByText(es.treatments.serviceWithoutCost)).toBeDefined()
    const link = screen.getByRole('link', { name: /Abrir Servicios/ })
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['/services', '_blank'])
  })

  // Its cost stays as it was saved, whatever is written now in the service
  it('says it of the treatment itself when it was already saved without a cost', () => {
    show({ values: { service_id: 's1', quantity: undefined }, costCents: 0 })
    expect(screen.getByText(es.treatments.savedWithoutCost)).toBeDefined()
    expect(screen.queryByText(es.treatments.serviceWithoutCost)).toBeNull()
  })
})

describe('the box of an amount', () => {
  const box = (name: string) => document.getElementById(`treatment-${name}`) as HTMLInputElement

  // A new treatment starts with a zero, and 650 was read as 0650
  it.each(['margin_pct', 'sale_price', 'pending_balance'])('has %s selected on entering, so what is typed takes its place', (name) => {
    show({ values: {} })
    const select = vi.spyOn(box(name), 'select')
    act(() => box(name).focus())

    expect(select).toHaveBeenCalled()
  })

  it.each(['margin_pct', 'sale_price', 'pending_balance'])('does not keep the zero in front of %s', (name) => {
    show({ values: {} })
    act(() => box(name).focus())
    fireEvent.change(box(name), { target: { value: '0650' } })
    act(() => box(name).blur())

    expect(box(name).value).toBe('650')
  })
})
