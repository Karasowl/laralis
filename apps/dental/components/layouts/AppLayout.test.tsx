import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions/types'
import { AppLayout } from './AppLayout'

const state = vi.hoisted(() => ({ granted: [] as string[], replace: vi.fn() }))

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace: state.replace }) }))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/lib/i18n', () => ({ useT: () => (key: string) => key }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ workspace: {}, user: null }) }))
vi.mock('@/components/providers/theme-provider', () => ({ useTheme: () => ({ theme: 'light', setTheme: vi.fn() }) }))
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({
    can: (permission: Permission) => state.granted.includes(permission),
    canAny: (permissions: Permission[]) => permissions.some((permission) => state.granted.includes(permission)),
    loading: false,
    error: null,
  }),
}))
vi.mock('./Sidebar', () => ({
  Sidebar: ({ sections }: { sections: Array<{ items: Array<{ href: string }> }> }) => (
    <nav>{sections.flatMap(({ items }) => items.map(({ href }) => <a key={href} href={href}>{href}</a>))}</nav>
  ),
}))
vi.mock('./MobileHeader', () => ({ MobileHeader: () => null }))
vi.mock('./MobileMenu', () => ({ MobileMenu: () => null }))
vi.mock('./UserMenu', () => ({ UserMenu: () => null }))
vi.mock('./ContextIndicator', () => ({ ContextIndicator: () => null }))
vi.mock('@/components/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }))
vi.mock('@/components/onboarding/OnboardingListeners', () => ({ OnboardingListeners: () => null }))

const openAs = (...granted: Permission[]) => {
  state.granted = granted
  render(<AppLayout>panel</AppLayout>)
}
const links = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'))

describe('AppLayout', () => {
  beforeEach(() => state.replace.mockReset())

  it('does not offer the panel to who sees costs but nothing of the panel', async () => {
    openAs('expenses.view', 'patients.view', 'treatments.view')

    expect(links()).not.toContain('/')
    expect(links()).toContain('/expenses')
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith(links()[0]))
    expect(screen.queryByText('panel')).toBeNull()
  })

  it('opens the panel for who can see it', async () => {
    openAs('financial_reports.view')

    expect(links()).toContain('/')
    expect(await screen.findByText('panel')).toBeTruthy()
    expect(state.replace).not.toHaveBeenCalled()
  })
})
