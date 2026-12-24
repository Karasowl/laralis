import type { ReactNode } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PatientDetailPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'p1' }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}))

let treatments: () => Response
let permissions: object

beforeEach(() => {
  permissions = { workspaceRole: 'owner', clinicRole: null, permissions: {} }
  treatments = () => new Response(JSON.stringify({ data: [] }))
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.startsWith('/api/patients/p1')) {
      return new Response(JSON.stringify({ data: { id: 'p1', first_name: 'Ana', last_name: 'Prueba', created_at: '2026-12-01T15:00:00Z' } }))
    }
    if (url === '/api/permissions/my') return new Response(JSON.stringify(permissions))
    if (url.startsWith('/api/treatments')) return treatments()
    return new Response(JSON.stringify({ data: [] }))
  })
})
afterEach(() => vi.unstubAllGlobals())

const open = async () => {
  render(<SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}><PatientDetailPage /></SWRConfig>)
  await screen.findByTestId('patient-detail-page')
}

describe('the record of a patient', () => {
  it('shows the totals next to the history', async () => {
    await open()

    expect(await screen.findByText('patients.no_treatments_title')).toBeDefined()
    expect(screen.getByTestId('patient-detail-summary')).toBeDefined()
  })

  it('explains a rate that leaves out what was cancelled', async () => {
    const row = { patient_id: 'p1', treatment_date: '2026-12-01', price_cents: 50000, variable_cost_cents: 0, minutes: 30 }
    treatments = () => new Response(JSON.stringify({ data: [
      { ...row, id: 't1', status: 'completed' },
      { ...row, id: 't2', status: 'cancelled' },
    ] }))
    await open()

    // Nobody understands a 100% with one cancelled right below
    expect(await screen.findByText('100%')).toBeDefined()
    expect(screen.getByText('finished')).toBeDefined()
  })

  it('does not say that nothing was charged when the history could not be read', async () => {
    treatments = () => new Response('{"error":"boom"}', { status: 500 })
    await open()

    expect((await screen.findByRole('alert')).textContent).toContain('treatments.loadFailedTitle')
    expect(screen.queryByTestId('patient-detail-summary')).toBeNull()
  })

  it('leaves out the treatments for whoever may not see them', async () => {
    permissions = { workspaceRole: 'viewer', clinicRole: null, permissions: { 'patients.view': true } }
    treatments = () => new Response('{"error":"forbidden"}', { status: 403 })
    await open()

    await waitFor(() => expect(screen.queryByTestId('patient-treatment-history')).toBeNull())
    expect(screen.queryByTestId('patient-detail-summary')).toBeNull()
    expect(screen.getByTestId('patient-detail-info')).toBeDefined()
  })
})
