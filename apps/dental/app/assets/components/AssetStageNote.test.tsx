import { render } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset } from '@/lib/types'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { AssetStageNote } from './AssetStageNote'

// What people read is what is checked
vi.unmock('next-intl')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // Still December in the clinic, already January in UTC
  vi.setSystemTime(new Date('2027-01-01T03:00:00Z'))
})
afterEach(() => void vi.useRealTimers())

const note = (purchase_date: string | null, locale: 'es' | 'en' = 'es') => {
  const asset = { id: 'chair', name: 'Sillón', purchase_price_cents: 12000000, depreciation_months: 60, purchase_date } as Asset
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={(locale === 'es' ? es : en) as unknown as AbstractIntlMessages}>
      <AssetStageNote asset={asset} />
    </NextIntlClientProvider>
  )
  return container.textContent
}

it('says how much a purchase that is still to come will add, and since when', () => {
  expect(note('2027-03-15')).toBe('Suma $2,000.00 al mes desde marzo de 2027.')
  expect(note('2027-01-01', 'en')).toBe('Adds $2,000.00 a month from January 2027.')
})

it('says why the asset that already lasted its months goes on adding, and how much', () => {
  expect(note('2021-12-31')).toBe('Ya pasó el tiempo que iba a durar. Sigue sumando $2,000.00 al mes para que juntes lo del siguiente. Si ya no lo tienes, elimínalo.')
  expect(note('2020-02-01', 'en')).toContain('It keeps adding $2,000.00 a month so you can save for the next one.')
})

it.each(['2022-01-01', '2026-12-31', null])('says nothing of the one in use, bought on %s', (purchase_date) => {
  expect(note(purchase_date)).toBe('')
})
