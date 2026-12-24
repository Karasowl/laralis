import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MarketingPage from './page'

const state = vi.hoisted(() => ({
  clinic: { id: 'clinic' }, loading: false, failed: false, noClinics: false, access: { marketing: true },
}))

vi.mock('@/components/dashboard/panel/use-panel-access', () => ({ usePanelAccess: () => state }))
vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/app/settings/marketing/MarketingSettingsClient', () => ({ default: () => <p>campaigns</p> }))

/** What the server answers to "can this person read the campaigns?" */
const serverSays = (body: object, status = 200) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
}

// Another clinic for each test: the request hook may remember what it answered about the previous one
let test = 0

beforeEach(() => {
  test += 1
  Object.assign(state, {
    clinic: { id: `clinic-${test}` }, loading: false, failed: false, noClinics: false, access: { marketing: true },
  })
  serverSays({ allowed: false })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('MarketingPage', () => {
  it('shows the campaigns to who can read them', () => {
    render(<MarketingPage />)
    expect(screen.getByText('campaigns')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says there is no permission instead of offering a first platform', async () => {
    state.access = { marketing: false }
    render(<MarketingPage />)
    expect(await screen.findByText('description')).toBeTruthy()
    expect(screen.queryByText('campaigns')).toBeNull()
  })

  it('opens when the server lets in who the list of permissions leaves out', async () => {
    state.access = { marketing: false }
    serverSays({ allowed: true })
    render(<MarketingPage />)
    expect(await screen.findByText('campaigns')).toBeTruthy()
    expect(screen.queryByText('description')).toBeNull()
  })

  it('does not close the door when it could not ask', async () => {
    state.access = { marketing: false }
    serverSays({ error: 'Invalid request' }, 400)
    render(<MarketingPage />)
    expect(await screen.findByText('campaigns')).toBeTruthy()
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

  it('takes who has no clinic to the page where they are created', () => {
    Object.assign(state, { clinic: null, noClinics: true })
    render(<MarketingPage />)
    expect(screen.getByRole('link', { name: 'goToClinics' }).getAttribute('href')).toBe('/settings/workspaces#clinics-section')
    expect(screen.queryByText('campaigns')).toBeNull()
  })
})
