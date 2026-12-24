import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MarketingPage from './page'

const state = vi.hoisted(() => ({ loading: false, failed: false, access: { marketing: true } }))

vi.mock('@/components/dashboard/panel/use-panel-access', () => ({ usePanelAccess: () => state }))
vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/app/settings/marketing/MarketingSettingsClient', () => ({ default: () => <p>campaigns</p> }))

beforeEach(() => { Object.assign(state, { loading: false, failed: false, access: { marketing: true } }) })

describe('MarketingPage', () => {
  it('shows the campaigns to who can read them', () => {
    render(<MarketingPage />)
    expect(screen.getByText('campaigns')).toBeTruthy()
  })

  it('says there is no permission instead of offering a first platform', () => {
    state.access = { marketing: false }
    render(<MarketingPage />)
    expect(screen.queryByText('campaigns')).toBeNull()
    expect(screen.getByText('description')).toBeTruthy()
  })

  it('waits for the clinic before asking for its campaigns', () => {
    state.loading = true
    render(<MarketingPage />)
    expect(screen.queryByText('campaigns')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers to try again when the clinic or the permissions could not be read', () => {
    state.failed = true
    state.access = { marketing: false }
    render(<MarketingPage />)
    expect(screen.getByRole('button', { name: 'retry' })).toBeTruthy()
    expect(screen.queryByText('description')).toBeNull()
  })
})
