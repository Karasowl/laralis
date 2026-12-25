import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { NextRequest } from 'next/server'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAllPermissions } from '@/lib/permissions/types'
import es from '@/messages/es.json'
import { stored } from '@/tests/helpers/convex-on-tables'

// The list of treatments and the record of a patient as a person uses them: the real screens, texts, routes and accounts

vi.unmock('next-intl')
vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: CLINIC, userId: 'u1' }) }))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    isAllowed(permission) ? null : Response.json({ error: 'forbidden' }, { status: 403 }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/google-calendar', () => ({}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient)
vi.mock('@/lib/convex/server', async () => {
  const { buildTreatmentPage } = await import('@/convex/lib/treatmentPage')
  const { convexServer } = await import('@/tests/helpers/convex-on-tables')
  return {
    ...convexServer,
    getConvexTreatmentsPage: async (request: Parameters<typeof buildTreatmentPage>[0]['request']) =>
      buildTreatmentPage({ request, treatments: stored.treatments, patients: stored.patients, services: stored.services, truncated: false }),
  }
})
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: CLINIC } }) }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  // As Next.js does, what is written in the address is read again
  const listen = (tell: () => void) => { const timer = setInterval(tell, 10); return () => clearInterval(timer) }
  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(listen, () => window.location.search)),
    useParams: () => ({ id: ANA }),
    useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  }
})

import { GET as listTreatments } from '@/app/api/treatments/route'
import { GET as readTreatment, PUT as changeTreatment } from '@/app/api/treatments/[id]/route'
import { GET as listPatients } from '@/app/api/patients/route'
import { GET as readPatient } from '@/app/api/patients/[id]/route'
import { GET as listServices } from '@/app/api/services/route'
import PatientDetailPage from '../patients/[id]/page'
import TreatmentsPage from './page'

const CLINIC = '66666666-6666-4666-8666-666666666666'
const ANA = '77777777-7777-4777-8777-777777777777'
const LUIS = '77777777-7777-4777-8777-777777777778'
const CLEANING = '88888888-8888-4888-8888-888888888888'
const FILLING = '88888888-8888-4888-8888-888888888889'

/** What this person may not do */
let denied: string[] = []
const isAllowed = (permission: string) => !denied.includes(permission)

type Route = (request: NextRequest, context: { params: { id: string } }) => Promise<Response>
const serve: [RegExp, Route][] = [
  [/^\/api\/treatments\/([^/?]+)$/, (request, context) => (request.method === 'PUT' ? changeTreatment : readTreatment)(request, context)],
  [/^\/api\/treatments$/, listTreatments as Route],
  [/^\/api\/patients\/([^/?]+)$/, readPatient as Route],
  [/^\/api\/patients$/, listPatients as Route],
  [/^\/api\/services$/, listServices as Route],
]

/** As the server gives them: every one that is not denied */
const permissions = () => ({
  workspaceRole: 'viewer', clinicRole: null,
  permissions: Object.fromEntries(getAllPermissions().map((permission) => [permission, isAllowed(permission)])),
})

async function answer(url: string, init?: RequestInit) {
  const { pathname } = new URL(url, 'http://localhost')
  if (pathname === '/api/permissions/my') return Response.json(permissions())
  if (pathname.endsWith('/credit')) return Response.json({ data: { balance_cents: 0, movements: [] } })
  const [pattern, route] = serve.find(([path]) => path.test(pathname)) ?? []
  if (!pattern || !route) return Response.json({ data: [], conflicts: [] })
  return route(
    new NextRequest(new URL(url, 'http://localhost'), { method: init?.method, headers: init?.headers, body: init?.body }),
    { params: { id: pathname.match(pattern)?.[1] ?? '' } }
  )
}

const row = (id: string, extra: object) => ({
  id, clinic_id: CLINIC, patient_id: ANA, service_id: CLEANING, treatment_date: '2026-06-01', treatment_time: '10:00',
  duration_minutes: 30, status: 'completed', price_cents: 80000, amount_paid_cents: 80000, pending_balance_cents: 0, is_paid: true,
  variable_cost_cents: 10000, fixed_cost_per_minute_cents: 500, margin_pct: 60, created_at: '2026-06-01T10:00:00Z', ...extra,
})
/** A clinic that has been working for months */
const history = () => [
  row('paid', {}),
  row('owed', { treatment_date: '2026-05-04', amount_paid_cents: 50000, pending_balance_cents: 30000, is_paid: false }),
  row('without cost', { patient_id: LUIS, treatment_date: '2026-05-10', variable_cost_cents: 0, fixed_cost_per_minute_cents: 0 }),
  row('given back', { patient_id: LUIS, treatment_date: '2026-05-11', is_refunded: true }),
  row('forgotten', { service_id: FILLING, treatment_date: '2026-06-02', status: 'scheduled', price_cents: 120000, amount_paid_cents: 0, pending_balance_cents: 120000, is_paid: false }),
  row('ahead', { treatment_date: '2026-06-20', status: 'scheduled', amount_paid_cents: 20000, pending_balance_cents: 60000, is_paid: false }),
]

let isPhone = false
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-10T18:00:00Z'))
  denied = []
  isPhone = false
  for (const table of Object.keys(stored)) delete stored[table]
  Object.assign(stored, {
    patients: [
      { id: ANA, clinic_id: CLINIC, first_name: 'Ana', last_name: 'Prueba', acquisition_type: 'organic' },
      { id: LUIS, clinic_id: CLINIC, first_name: 'Luis', last_name: 'Ejemplo' },
    ],
    services: [
      { id: CLEANING, clinic_id: CLINIC, name: 'Limpieza', price_cents: 80000 },
      { id: FILLING, clinic_id: CLINIC, name: 'Resina', price_cents: 120000 },
    ],
    treatments: history(), patient_credits: [], public_bookings: [],
  })
  vi.stubGlobal('fetch', vi.fn(answer))
  vi.stubGlobal('matchMedia', () => ({ matches: isPhone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const show = (screenOfApp: ReactNode) => render(
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    <NextIntlClientProvider locale="es" messages={es as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
      {screenOfApp}
    </NextIntlClientProvider>
  </SWRConfig>
)
const openList = async (query = '') => {
  window.history.replaceState(null, '', `/treatments${query}`)
  show(<TreatmentsPage />)
  await screen.findByText('Te deben')
}
/** All that a card says, as it is read */
const card = (title: string) => screen.getByText(title).closest<HTMLElement>('[class*="rounded"]')!.textContent
const rowOf = (text: string | RegExp) => screen.getAllByText(text)[0].closest('tr')!
const menuOf = (text: string | RegExp) => {
  fireEvent.keyDown(within(rowOf(text)).getByRole('button', { name: 'Acciones' }), { key: 'Enter' })
  return screen.findAllByRole('menuitem')
}
/** A person reads the window before answering it */
const leaveOwed = async () => {
  const button = within(await screen.findByRole('dialog', { name: 'Completar y cobrar' })).getByRole('button', { name: 'Dejar por cobrar' })
  vi.setSystemTime(Date.now() + 1000)
  fireEvent.click(button)
}
const treatment = (id: string) => stored.treatments.find((saved) => saved.id === id)!

describe('a clinic that already had its treatments', () => {
  it('says what was done, what is owed for it, and what is still open', async () => {
    await openList()

    // Two that were paid and one with a balance. The one that was given back is not income
    await waitFor(() => expect(card('Precio de los tratamientos hechos')).toContain('$2,400.00'))
    expect(card('Precio promedio por tratamiento')).toContain('$800.00')
    expect(card('Tratamientos y citas')).toContain('6')
    expect(card('Citas sin cerrar')).toContain('1Ya pasó y sigue como Pendiente')
    expect(card('Te deben')).toContain('$300.00Por 1 tratamiento ya hecho. Aparte, $1,800.00 por cobrar en citas')

    expect(rowOf(/^4 may/).textContent).toContain('$800.00Debe $300.00')
    expect(rowOf(/^4 may/).textContent).toContain('$550.00')
    expect(rowOf(/^10 may/).textContent).toContain('Sin costo registrado')
    expect(rowOf(/^11 may/).textContent).toContain('-$250.00')
    expect(rowOf(/^20 jun/).textContent).toContain('Por cobrar $600.00')
    expect(rowOf(/^2 jun/).textContent).toContain('Sin cerrar')
  })

  it('closes the appointment that nobody closed, from the card to the charge', async () => {
    await openList()
    fireEvent.click(await screen.findByText('Citas sin cerrar'))
    expect(await screen.findByText(/^Las que dicen "Sin cerrar" ya pasaron/)).toBeDefined()
    await waitFor(() => expect(screen.queryAllByText(/^4 may/)).toEqual([]))

    fireEvent.click((await menuOf(/^2 jun/))[0])
    await leaveOwed()

    await waitFor(() => expect(treatment('forgotten')).toMatchObject({ status: 'completed', pending_balance_cents: 120000 }))
    await waitFor(() => expect(card('Citas sin cerrar')).toContain('0Ninguna cita pasada sigue como Pendiente'))
    expect(card('Te deben')).toContain('$1,500.00Por 2 tratamientos ya hechos')
  })

  it('goes back to what it was when the change is undone', async () => {
    await openList()
    await screen.findByText(/^2 jun/)
    const before = [card('Precio de los tratamientos hechos'), card('Citas sin cerrar'), card('Te deben')]
    fireEvent.click((await menuOf(/^2 jun/))[0])
    await leaveOwed()
    await waitFor(() => expect(card('Precio de los tratamientos hechos')).toContain('$3,600.00'))

    fireEvent.keyDown(within(rowOf(/^2 jun/)).getByRole('button', { name: 'Estado: Completado' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Pendiente' }))
    await waitFor(() => expect(treatment('forgotten').status).toBe('scheduled'))
    await waitFor(() => expect([card('Precio de los tratamientos hechos'), card('Citas sin cerrar'), card('Te deben')]).toEqual(before))
  })
})

describe('a clinic that is starting', () => {
  it('does not read as a loss while there are only appointments', async () => {
    stored.treatments = [row('ahead', { treatment_date: '2026-06-20', status: 'scheduled', amount_paid_cents: 0, pending_balance_cents: 80000 })]
    await openList()

    await waitFor(() => expect(card('Te deben')).toContain('$0.00Por tratamientos ya hechos. Aparte, $800.00 por cobrar en citas'))
    expect(card('Citas sin cerrar')).toContain('0Ninguna cita pasada sigue como Pendiente')
    expect(screen.queryByText('Precio de los tratamientos hechos')).toBeNull()
    expect(screen.queryByText('Precio promedio por tratamiento')).toBeNull()
  })

  it('has nothing to say of money without a single treatment', async () => {
    stored.treatments = []
    await openList()

    await waitFor(() => expect(card('Te deben')).toContain('$0.00Por tratamientos ya hechos'))
    expect(card('Tratamientos y citas')).toContain('0')
    expect(screen.queryByText('Precio de los tratamientos hechos')).toBeNull()
  })
})

describe('someone who may not see the reports', () => {
  it('reads what is owed, and nothing of what the clinic makes', async () => {
    denied = ['financial_reports.view', 'treatments.edit', 'treatments.delete']
    await openList()

    await waitFor(() => expect(card('Te deben')).toContain('$300.00'))
    for (const title of ['Precio de los tratamientos hechos', 'Precio promedio por tratamiento', 'Citas sin cerrar']) {
      expect(screen.queryByText(title)).toBeNull()
    }
    // May charge, but not say that something was done
    expect((await menuOf(/^2 jun/)).map(({ textContent }) => textContent)).not.toContain('Ya se hizo')
  })
})

describe('on a phone', () => {
  it('says the same with the finger', async () => {
    isPhone = true
    await openList('?status=pending&to=2026-06-09')

    expect(await screen.findByText(/^Las que dicen "Sin cerrar"/)).toBeDefined()
    expect(screen.getAllByText('Sin cerrar').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Por cobrar $1,200.00').length).toBeGreaterThan(0)
  })
})

describe('the record of a patient who owes', () => {
  const openRecord = async () => {
    window.history.replaceState(null, '', `/patients/${ANA}`)
    show(<PatientDetailPage />)
    await screen.findByTestId('patient-detail-summary')
  }

  it('says of what they owe, and leads to charge exactly that', async () => {
    await openRecord()
    await waitFor(() => expect(card('Ha pagado')).toContain('$1,300.00Más $200.00 de anticipo en citas'))
    expect(card('Debe')).toContain('$300.00Por lo que ya se le hizo')
    expect(card('Total de sus tratamientos')).toContain('$1,600.00Completados, pagados o no')
    expect(screen.getByTestId('patient-debts').textContent).toMatch(/^Lo que debe:Limpieza, 4 de mayo de 2026\$300\.00$/)
    expect(screen.getByText('Vio tus redes o tu página, sin anuncio')).toBeDefined()

    const { search } = new URL(screen.getByRole('link', { name: 'Cobrar' }).getAttribute('href')!, 'http://localhost')
    cleanup()
    await openList(search)
    expect((await screen.findAllByText('Debe $300.00')).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/^1 jun/)).toEqual([])
  })
})
