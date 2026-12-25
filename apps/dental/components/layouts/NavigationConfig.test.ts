import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { getNavigationSections, type NavigationOptions } from './NavigationConfig'

const links = (options?: NavigationOptions) =>
  getNavigationSections((key: string) => key, options).flatMap((section) => section.items.map((item) => item.href))

describe('getNavigationSections', () => {
  it('shows only the screens the person can open', () => {
    const reception = ['patients.view', 'treatments.view', 'services.view']

    expect(links({ showDashboard: false, showFinance: false, can: (permission) => reception.includes(permission) }))
      .toEqual(['/treatments', '/patients', '/services', '/settings'])
  })

  it('offers the working hours to who can change the settings, without the finance screens', () => {
    const admin = ['patients.view', 'settings.view']

    expect(links({ showDashboard: false, showFinance: false, can: (permission) => admin.includes(permission) }))
      .toEqual(['/patients', '/time', '/settings'])
  })

  it('leaves out one finance screen without hiding the others', () => {
    const found = links({ can: (permission) => permission !== 'assets.view' })

    expect(found).toContain('/fixed-costs')
    expect(found).not.toContain('/assets')
  })

  it('keeps the screens of the costs together, and the settings on their own', () => {
    const sections = getNavigationSections((key: string) => key)
    const costs = sections.find((section) => section.title === 'navigation.yourCosts')

    expect(costs?.items.map((item) => item.href)).toEqual(['/time', '/assets', '/fixed-costs'])
    expect(sections.at(-1)).toMatchObject({ items: [{ href: '/settings' }] })
    expect(sections.at(-1)?.title).toBeUndefined()
  })

  it.each([
    ['es', es.navigation, ['Tus costos', 'Aparatos y mobiliario', 'Campañas', 'Configuración']],
    ['en', en.navigation, ['Your costs', 'Equipment and furniture', 'Campaigns', 'Settings']],
  ])('never uses the same name twice in the menu: %s', (_locale, texts, expected) => {
    const text = (key: string) => (texts as Record<string, unknown>)[key.replace('navigation.', '')]
    const names = getNavigationSections((key: string) => String(text(key)))
      .flatMap((section) => [section.title, ...section.items.map((item) => item.label)])
      .filter(Boolean)

    expect(new Set(names).size).toBe(names.length)
    expect(names).toEqual(expect.arrayContaining(expected))
    expect(names).not.toContain('undefined')
  })

  it('shows every link while the permissions are not known', () => {
    expect(links()).toHaveLength(14)
  })
})
