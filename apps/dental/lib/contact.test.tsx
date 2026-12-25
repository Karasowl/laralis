import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BillingPage from '@/app/billing/page'
import HelpPage from '@/app/help/page'
import PrivacyPage from '@/app/privacy/page'
import TermsPage from '@/app/terms/page'
import { AuthLayout } from '@/components/auth/AuthLayout'
import en from '@/messages/en.json'
import es from '@/messages/es.json'

const place = vi.hoisted(() => ({ email: '' }))

vi.unmock('next-intl')
vi.mock('@/lib/contact', () => ({
  get CONTACT_EMAIL() {
    return place.email
  },
}))
vi.mock('@/components/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }))
vi.mock('@/components/ui/theme-toggle', () => ({ ThemeToggle: () => null }))

type Language = [locale: string, messages: typeof es]

const LANGUAGES: Language[] = [
  ['es', es],
  ['en', en as unknown as typeof es],
]

const SCREENS: [string, ReactNode][] = [
  ['privacy', <PrivacyPage key="privacy" />],
  ['terms', <TermsPage key="terms" />],
  ['help', <HelpPage key="help" />],
  ['billing', <BillingPage key="billing" />],
  ['the account screens', <AuthLayout key="account">form</AuthLayout>],
]

const show = (screenToShow: ReactNode, [locale, messages]: Language) =>
  render(
    <NextIntlClientProvider locale={locale} messages={messages as never} timeZone="America/Mexico_City">
      {screenToShow}
    </NextIntlClientProvider>
  ).container

const everyText = (value: unknown): string[] =>
  value && typeof value === 'object' ? Object.values(value).flatMap(everyText) : [String(value)]

beforeEach(() => {
  place.email = ''
})

describe.each(LANGUAGES)('the contact email in %s', (...language) => {
  const messages = language[1]

  it('is not written in any text', () => {
    expect(everyText(messages).filter((text) => text.includes('@laralis.com'))).toEqual([])
  })

  it.each(SCREENS)('leaves nothing in %s while it is empty', (_name, content) => {
    const container = show(content, language)
    expect(container.textContent).not.toMatch(/@|soporte|support|contáct|contact us|escríb[ea]nos|write to us|\{|sections\./i)
    expect(container.querySelector('a[href^="mailto"]')).toBeNull()
  })

  it.each(SCREENS)('shows in %s when there is one', (_name, content) => {
    place.email = 'hola@laralis.test'
    expect(show(content, language).textContent).toContain('hola@laralis.test')
  })

  it('does not say when it will be answered', () => {
    place.email = 'hola@laralis.test'
    for (const [, content] of SCREENS) {
      expect(show(content, language).textContent).not.toMatch(/\b48\b|\b30 d(ías|ays)|respond/i)
    }
  })

  it('says where the data is and what the person can do with it', () => {
    show(<PrivacyPage />, language)
    const text = document.body.textContent
    expect(text).toContain('Convex')
    expect(text).not.toContain('Supabase')
    expect(text).toContain(messages.settings.hub.items['export-import'].title)
    expect(text).toContain(messages.settings.hub.items.reset.title)
    expect(screen.getByText(/24 de diciembre de 2026|December 24, 2026/)).toBeTruthy()
  })
})
