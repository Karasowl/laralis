import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import en from '@/messages/version.en.json'
import es from '@/messages/version.es.json'
import { VersionBadge } from './VersionBadge'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const TEXTS = { es, en }
const SHOWN_TYPES = ['added', 'improved', 'fixed', 'removed', 'ui', 'security', 'performance'] as const

function openWindow(locale: 'es' | 'en') {
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={TEXTS[locale] as unknown as AbstractIntlMessages}
      // The app also keeps quiet about a text that does not exist
      onError={() => {}}
    >
      <VersionBadge />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByRole('button'))
  return screen.getByRole('dialog')
}

describe.each(['es', 'en'] as const)('the window that tells what changed, in %s', (locale) => {
  const { releases, types } = TEXTS[locale].version
  const written = Object.values(releases) as Array<Partial<Record<(typeof SHOWN_TYPES)[number], string[]>>>

  it('shows no key in the place of a text', () => {
    expect(openWindow(locale).textContent).not.toContain('version.')
  })

  it('has a heading for each list of changes, and none for the lists that a version does not have', () => {
    const shown = within(openWindow(locale)).getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent)
    expect(shown).toEqual(written.flatMap((release) => SHOWN_TYPES.filter((type) => release[type]).map((type) => types[type])))
  })

  it('shows every change that is written', () => {
    const shown = within(openWindow(locale)).getAllByRole('listitem').map((item) => item.textContent)
    expect(shown).toEqual(written.flatMap((release) => SHOWN_TYPES.flatMap((type) => release[type] ?? [])))
  })
})
