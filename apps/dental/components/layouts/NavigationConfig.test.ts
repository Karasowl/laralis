import { describe, expect, it } from 'vitest'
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

  it('shows every link while the permissions are not known', () => {
    expect(links()).toHaveLength(14)
  })
})
