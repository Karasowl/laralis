import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { SecuritySettingsClient } from './SecuritySettingsClient'

vi.unmock('next-intl')
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

describe.each([
  ['es', es, ['Contraseña', 'Otros dispositivos']],
  ['en', en, ['Password', 'Other devices']],
])('the security screen in %s', (locale, messages, titles) => {
  it('has the password and the other devices, and nothing else', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(
      <NextIntlClientProvider locale={locale} messages={messages as never} timeZone="America/Mexico_City">
        <SecuritySettingsClient />
      </NextIntlClientProvider>
    )
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(titles)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('is not announced with more than that anywhere', () => {
    expect(JSON.stringify(messages)).not.toMatch(/dos (pasos|factores)|two[- ](step|factor)|authenticator|2FA/i)
  })
})
