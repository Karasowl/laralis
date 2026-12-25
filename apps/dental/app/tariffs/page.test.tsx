import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import TariffsPage from './page'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => children }))

const show = (locale: 'es' | 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={{ es, en }[locale] as unknown as AbstractIntlMessages}>
      <TariffsPage />
    </NextIntlClientProvider>
  )

describe('the old page of prices', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })
  afterEach(() => vi.useRealTimers())

  it('leaves its place in the history, so going back from Servicios does not return here', () => {
    show('es')
    act(() => void vi.advanceTimersByTime(5000))
    expect(router.replace.mock.calls).toEqual([['/services']])
    expect(router.push).not.toHaveBeenCalled()
  })

  it('does the same with the button', () => {
    show('es')
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Servicios' }))
    expect(router.replace.mock.calls).toEqual([['/services']])
    expect(router.push).not.toHaveBeenCalled()
  })

  it.each([
    ['es', 'Las tarifas ahora están en Servicios'],
    ['en', 'Prices are now in Services'],
  ] as const)('says in %s where the prices are, without technical words', (locale, title) => {
    show(locale)
    screen.getByRole('heading', { name: title })
    expect(document.body.textContent).not.toMatch(/deprec|migra|módulo|module/i)
  })
})
