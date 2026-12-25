import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { mutate, SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PatientDetailPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'p1' }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}))

const ana = {
  id: 'p1', first_name: 'Ana', last_name: 'Prueba', phone: '7225550101', notes: 'Prefiere la mañana', created_at: '2026-12-01T15:00:00Z',
}
const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status })

let patient: () => Response | Promise<Response>
let treatments: () => Response
let inFavorCents: number
let permissions: object

beforeEach(() => {
  patient = () => answer(200, { data: ana })
  permissions = { workspaceRole: 'owner', clinicRole: null, permissions: {} }
  treatments = () => new Response(JSON.stringify({ data: [] }))
  inFavorCents = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.startsWith('/api/patients/p1/credit')) return answer(200, { data: {
      balance_cents: inFavorCents,
      movements: inFavorCents ? [{ id: 'm1', amount_cents: inFavorCents, kind: 'cancelled', created_at: '2026-12-02T15:00:00Z', treatment: null }] : [],
    } })
    if (url.startsWith('/api/patients/p1')) return patient()
    if (url === '/api/permissions/my') return new Response(JSON.stringify(permissions))
    if (url.startsWith('/api/treatments')) return treatments()
    return new Response(JSON.stringify({ data: [] }))
  })
})
afterEach(() => vi.unstubAllGlobals())

const page = (memory = new Map()) => (
  <SWRConfig value={{ provider: () => memory, shouldRetryOnError: false }}><PatientDetailPage /></SWRConfig>
)

const open = async (memory = new Map()) => {
  const view = render(page(memory))
  await screen.findByTestId('patient-detail-page')
  return view
}

describe('the record of a patient', () => {
  it('shows the totals next to the history', async () => {
    await open()

    expect(await screen.findByText('patients.no_treatments_title')).toBeDefined()
    expect(screen.getByTestId('patient-detail-summary')).toBeDefined()
  })

  it('tells what was paid from what is owed, and leaves out what was given back', async () => {
    const row = { patient_id: 'p1', treatment_date: '2026-12-01', price_cents: 50000, minutes: 30 }
    treatments = () => new Response(JSON.stringify({ data: [
      { ...row, id: 't1', status: 'completed', amount_paid_cents: 35000, pending_balance_cents: 15000 },
      { ...row, id: 't2', status: 'completed', is_refunded: true, amount_paid_cents: 50000, pending_balance_cents: 0 },
      { ...row, id: 't3', status: 'scheduled', amount_paid_cents: 10000, pending_balance_cents: 40000 },
    ] }))
    await open()

    await waitFor(() => expect(screen.getByTestId('patient-detail-summary').textContent).toContain('$500.00'))
    const summary = screen.getByTestId('patient-detail-summary').textContent
    expect(summary).toContain('paid$350.00')
    expect(summary).toContain('deposit_note')
    expect(summary).toContain('owes$150.00')
  })

  it('says that a treatment whose patient did not show up is cancelled', async () => {
    treatments = () => new Response(JSON.stringify({ data: [
      { id: 't1', patient_id: 'p1', treatment_date: '2026-12-01', price_cents: 50000, minutes: 1, status: 'no_show' },
    ] }))
    await open()

    expect((await screen.findAllByText('treatments.states.cancelled')).length).toBeGreaterThan(0)
    expect(screen.queryByText('treatments.states.no_show')).toBeNull()
  })

  it('says what they owe for what is done, and apart what the appointments will be', async () => {
    const row = { patient_id: 'p1', treatment_date: '2026-12-01', price_cents: 200000, minutes: 30, service: { name: 'Limpieza' } }
    treatments = () => new Response(JSON.stringify({ data: [
      { ...row, id: 't1', status: 'completed', pending_balance_cents: 30000 },
      { ...row, id: 't2', status: 'scheduled', pending_balance_cents: 200000 },
    ] }))
    await open()

    const debts = await screen.findByTestId('patient-debts')
    expect(within(debts).getAllByText('$300.00')).toHaveLength(1)
    expect(debts.textContent).toContain('Limpieza')
    expect(debts.textContent).toContain('1 de diciembre')
    expect(screen.getByText('inAppointments')).toBeDefined()
  })

  it.each([
    ['charging, when they owe and the person may charge', 30000, true, 'patients.charge', '/treatments?patient_id=p1&balance=1'],
    ['their treatments, when the person may not charge', 30000, false, 'treatments.viewTreatments', '/treatments?patient_id=p1'],
    ['their treatments, when they owe nothing', 0, true, 'treatments.viewTreatments', '/treatments?patient_id=p1'],
  ])('leads to %s', async (_name, pending_balance_cents, mayCharge, name, href) => {
    permissions = { workspaceRole: 'viewer', clinicRole: null, permissions: {
      'patients.view': true, 'treatments.view': true, 'treatments.mark_paid': mayCharge,
    } }
    treatments = () => new Response(JSON.stringify({ data: [
      { id: 't1', patient_id: 'p1', treatment_date: '2026-12-01', price_cents: 200000, minutes: 30, status: 'completed', pending_balance_cents },
    ] }))
    await open()

    await waitFor(() => expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(href))
  })

  it('does not say that nothing was charged when the history could not be read', async () => {
    treatments = () => new Response('{"error":"boom"}', { status: 500 })
    await open()

    expect((await screen.findByRole('alert')).textContent).toContain('treatments.loadFailedTitle')
    expect(screen.queryByTestId('patient-detail-summary')).toBeNull()
  })

  it('says what they have in favor, and what is left when it is used', async () => {
    const reads = () => act(async () => { await mutate((key) => String(key).includes('/credit')) })
    inFavorCents = 40000
    render(<PatientDetailPage />)
    expect((await screen.findByTestId('patient-credit')).textContent).toContain('$400.00')

    // Every change that is sent reads again what is on screen
    inFavorCents = 15000
    await reads()
    expect(screen.getByTestId('patient-credit').textContent).toContain('$150.00')
  })

  it('leaves out the treatments for whoever may not see them', async () => {
    permissions = { workspaceRole: 'viewer', clinicRole: null, permissions: { 'patients.view': true } }
    treatments = () => new Response('{"error":"forbidden"}', { status: 403 })
    inFavorCents = 40000
    await open()

    await waitFor(() => expect(screen.queryByTestId('patient-treatment-history')).toBeNull())
    expect(screen.queryByTestId('patient-detail-summary')).toBeNull()
    expect(screen.queryByTestId('patient-credit')).toBeNull()
    expect(screen.getByTestId('patient-detail-info')).toBeDefined()
  })
})

describe('the patient of the record', () => {
  it('says that it is loading while it is tried again', async () => {
    patient = () => answer(500, { error: 'boom' })
    render(page())
    const retry = await screen.findByRole('button', { name: 'treatments.retry' })
    let arrive: (response: Response) => void
    patient = () => new Promise((resolve) => { arrive = resolve })
    fireEvent.click(retry)

    expect(await screen.findByText('common.loading')).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => arrive(answer(200, { data: ana })))
    expect(await screen.findByTestId('patient-detail-page')).toBeDefined()
  })

  it('does not show for a moment the old phone of a patient that was just corrected', async () => {
    const memory = new Map()
    const { unmount } = await open(memory)
    unmount()
    patient = () => answer(200, { data: { ...ana, phone: '7225550102' } })
    render(page(memory))

    expect(screen.queryByText('7225550101')).toBeNull()
    expect(await screen.findByText('7225550102')).toBeDefined()
  })
})

describe('a record that was left open', () => {
  const comeBack = () => act(async () => {
    // SWR asks again at most once every few seconds, and a moment after the event
    vi.advanceTimersByTime(10_000)
    window.dispatchEvent(new Event('focus'))
    vi.advanceTimersByTime(1)
  })

  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })

  it('has the allergy that somebody else wrote when the person comes back', async () => {
    await open()
    patient = () => answer(200, { data: { ...ana, phone: '7225550102', notes: 'Alergia a la penicilina' } })
    await comeBack()

    expect(await screen.findByText('Alergia a la penicilina')).toBeDefined()
    expect(screen.getByText('7225550102')).toBeDefined()
  })

  it('keeps what it had when it cannot be read again', async () => {
    await open()
    const fail = vi.fn(() => answer(500, { error: 'boom' }))
    patient = fail
    await comeBack()

    expect(fail).toHaveBeenCalled()
    expect(screen.getByText('Prefiere la mañana')).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says that the patient is gone, with the way back', async () => {
    await open()
    patient = () => answer(404, { error: 'patient_not_found' })
    await comeBack()

    expect((await screen.findByRole('alert')).textContent).toContain('patients.notFound')
    expect(screen.getByRole('button', { name: 'back' })).toBeDefined()
    expect(screen.queryByText('Prefiere la mañana')).toBeNull()
  })
})
