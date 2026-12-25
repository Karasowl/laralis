import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { format } from 'date-fns'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeTreatments } from '@/convex/treatmentList'
import type { Patient, Treatment, useTreatments } from '@/hooks/use-treatments'
import { translatePage } from '@/lib/patients/translated-page'
import TreatmentsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
let missingPermissions: string[] = []
vi.mock('@/lib/patients/use-allowed', () => ({
  useAllowed: () => (permission: string) => !missingPermissions.includes(permission),
}))
vi.mock('@/components/ui/select-with-create', () => ({ SelectWithCreate: () => null }))
vi.mock('@/hooks/use-treatments', () => ({
  useTreatments: (options: { listQuery?: object }) => {
    asked = options.listQuery
    return list
  },
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: (namespace?: string) => (key: string, values?: object) =>
    [namespace, key].filter(Boolean).join('.') + (values ? ` ${Object.values(values).join(' ')}` : ''),
}))

type List = ReturnType<typeof useTreatments>

const ana: Patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' }
const eva: Patient = { id: 'p2', first_name: 'Eva', last_name: 'Prueba' }

const treatmentOf = (patient: Patient) => ({
  id: `t-${patient.id}`,
  patient_id: patient.id,
  patient,
  service: { name: 'Limpieza' },
  treatment_date: '2026-12-01',
  minutes: 30,
  price_cents: 80000,
  pending_balance_cents: 30000,
  status: 'completed',
} as Treatment)

const noTotals = summarizeTreatments([])

/** What the page reads. By default everything has arrived, and the clinic has nothing */
const listWith = (changes: Partial<List> = {}): Partial<List> => ({
  treatments: [],
  patients: [],
  services: [],
  loading: false,
  loadFailed: false,
  loadingOptions: false,
  readingPatients: false,
  optionsFailed: false,
  summary: noTotals,
  filteredSummary: noTotals,
  pagination: { page: 0, pageSize: 50, total: changes.treatments?.length ?? 0, pageCount: 1, truncated: false },
  paginationReady: true,
  loadRelatedData: async () => ({ services: [] }),
  ...changes,
})

let list: Partial<List>
/** What the page asks the server for */
let asked: object | undefined

const open = (query = '') => {
  window.history.replaceState(null, '', `/treatments${query}`)
  return render(<TreatmentsPage />)
}

beforeEach(() => {
  missingPermissions = []
  list = listWith()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

describe('the treatments of a single patient', () => {
  const banner = () => screen.getByRole('link', { name: 'treatments.removeFilter' }).parentElement?.parentElement?.textContent

  // Without the banner the owner reads what one patient paid as the income of the clinic
  it('says whose they are when the patients could not be read, because the rows also bring the name', () => {
    list = listWith({ treatments: [treatmentOf(ana)], optionsFailed: true })
    open('?patient_id=p1')

    expect(banner()).toContain('treatments.showingTreatmentsFor Ana Prueba (1)')
  })

  it.each([
    ['the patients could not be read', { optionsFailed: true }],
    ['the patients are still loading', { loadingOptions: true }],
    ['the ones of a while ago are being read again', { readingPatients: true }],
    ['the rows are still on their way', { loading: true }],
  ])('says that they are of a single patient, and not yet that the patient is not here, when %s', (_name, changes) => {
    list = listWith({ patients: [eva], ...changes })
    const { rerender } = open('?patient_id=p1')
    expect(banner()).toContain('treatments.showingOnePatient')

    list = listWith({ patients: [eva] })
    rerender(<TreatmentsPage />)
    expect(banner()).toContain('treatments.patientNotHere')
  })

  it('says nothing of a patient when the list is the one of the whole clinic', () => {
    list = listWith({ treatments: [treatmentOf(ana)], patients: [ana] })
    open()

    expect(screen.queryByRole('link', { name: 'treatments.removeFilter' })).toBeNull()
  })
})

describe('an appointment of the calendar that takes long to arrive', () => {
  let answer: (response: Response) => void
  const arrive = async () => {
    await act(async () => answer(new Response(JSON.stringify({ data: treatmentOf(ana) }))))
    await act(async () => {})
  }

  beforeEach(() => {
    list = listWith({ treatments: [treatmentOf(eva)], patients: [ana, eva] })
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => { answer = resolve }))
  })

  it('opens', async () => {
    open('?edit=t-p1')
    await arrive()

    expect(screen.getByRole('heading', { name: 'treatments.editTreatment' })).toBeDefined()
  })

  it.each([
    ['charge', 'treatments.payment.registerPayment', 'treatments.payment.registerPayment'],
    ['give the money back to', 'treatments.refund.button', 'treatments.refund.title'],
    ['delete the treatment of', 'common.delete', 'treatments.deleteTreatment'],
  ])('does not open on top of the window to %s somebody else', async (_name, action, title) => {
    open('?edit=t-p1')
    fireEvent.keyDown(screen.getByRole('button', { name: 'common.actions' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: action }))
    await screen.findByRole('heading', { name: title })
    await arrive()

    expect(screen.queryByRole('heading', { name: 'treatments.editTreatment' })).toBeNull()
    expect(screen.getByRole('heading', { name: title })).toBeDefined()
  })

  it('does not take the place of the treatment that is being written', async () => {
    open('?edit=t-p1')
    fireEvent.click(screen.getByRole('button', { name: /addTreatment/ }))
    await arrive()

    expect(screen.getByRole('heading', { name: 'treatments.newTreatment' })).toBeDefined()
  })
})

it('offers the patients to filter by in the order of the alphabet', async () => {
  const names = ['Zoe', 'Ñusta', 'Norma', 'Álvaro', 'Óscar', 'Ana']
  list = listWith({ patients: names.map((name) => ({ id: name, first_name: name, last_name: '' })) })
  open()
  fireEvent.click(screen.getByRole('button', { name: 'treatments.filters.patient' }))

  const options = within(await screen.findByRole('dialog')).getAllByRole('button')
  expect(options.map(({ textContent }) => textContent)).toEqual(['Álvaro', 'Ana', 'Norma', 'Ñusta', 'Óscar', 'Zoe'])
})

it('says the price to filter by in pesos, and asks for it in cents', () => {
  open('?min=500&max=900.50')

  expect(screen.getByRole('button', { name: /treatments\.fields\.price/ }).textContent).toContain('$500 - $900.50')
  expect(asked).toMatchObject({ priceFrom: 50000, priceTo: 90050 })
})

describe('the cards on top', () => {
  const REPORTS = ['doneValue', 'totalTreatments', 'averagePrice', 'unclosed']
  const cards = () => [...REPORTS, 'owedToYou'].filter((name) => screen.queryByText(`treatments.summary.${name}`) !== null)
  const summary = { ...noTotals, treatmentsWithBalance: 2, pendingBalanceCents: 45000 }

  const withDone = { ...noTotals, totalTreatments: 5, successfulTreatments: 3, totalRevenue: 90000, averagePrice: 30000 }

  it('are all there for who sees the reports', () => {
    list = listWith({ summary: { ...summary, openPastAppointments: 4 }, filteredSummary: withDone })
    open()
    expect(cards()).toEqual([...REPORTS, 'owedToYou'])
  })

  // A price of zero and an average of zero read as a loss in a list full of appointments
  it('say nothing of price nor average while nothing is done', () => {
    list = listWith({ summary: { ...summary, openPastAppointments: 4 }, filteredSummary: { ...noTotals, totalTreatments: 5 } })
    open()

    expect(cards()).toEqual(['totalTreatments', 'unclosed', 'owedToYou'])
  })

  it('call the appointments by their name in their tab', () => {
    list = listWith({ summary: { ...summary, openPastAppointments: 4 }, filteredSummary: withDone })
    open('?type=appointments')

    expect(screen.getByText('treatments.summary.upcoming')).toBeTruthy()
    expect(cards()).toEqual(['unclosed', 'owedToYou'])
  })

  // The app is published a moment before the function of the server that counts them
  it('do not talk of the appointments that nobody closed while the server does not count them', () => {
    list = listWith({ summary, filteredSummary: withDone })
    open()

    expect(cards()).toEqual(['doneValue', 'totalTreatments', 'averagePrice', 'owedToYou'])
  })

  it('take to the appointments that nobody closed, and say there what to do with them', () => {
    list = listWith({
      treatments: [{ ...treatmentOf(ana), treatment_date: '2020-01-10', status: 'pending' }],
      summary: { ...summary, openPastAppointments: 1 }, filteredSummary: withDone,
    })
    const { rerender } = open('?q=limpieza&type=appointments')
    expect(screen.queryByText('treatments.unclosedGuide')).toBeNull()
    fireEvent.click(screen.getByText('treatments.summary.unclosed'))
    rerender(<TreatmentsPage />)

    expect(asked).toMatchObject({ typeFilter: 'all', statuses: ['pending'], hasBalance: false })
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    expect(new URLSearchParams(window.location.search).get('to')).toBe(format(yesterday, 'yyyy-MM-dd'))
    expect(new URLSearchParams(window.location.search).get('q')).toBeNull()
    expect(screen.getByText('treatments.unclosedGuide')).toBeTruthy()
  })

  // The answer of the server says it too, for the moment in which the permissions are not here yet
  it.each([
    ['their permissions say so', ['financial_reports.view'], noTotals],
    ['the server leaves the totals out', [], undefined],
  ])('say only what is owed to who does not see them, when %s', (_name, missing, filteredSummary) => {
    missingPermissions = missing
    list = listWith({ summary, filteredSummary })
    open()

    expect(cards()).toEqual(['owedToYou'])
    expect(screen.getByText('$450.00')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'treatments.payment.whoOwes 2' })).toBeTruthy()
  })
})

it('takes the person to the pending payments, which are not among the appointments', () => {
  list = listWith({ summary: { ...noTotals, treatmentsWithBalance: 3 } })
  open('?type=appointments')
  expect(asked).toMatchObject({ typeFilter: 'appointments', hasBalance: false })

  fireEvent.click(screen.getByRole('button', { name: /whoOwes/ }))
  expect(window.location.search).toBe('?balance=1')
})

// After charging a treatment in full the card said 360 and the button went on saying 361
it('counts the pending payments again with the page translated by the browser', async () => {
  const stopTranslating = translatePage()
  const owing = (treatmentsWithBalance: number) => listWith({ summary: { ...noTotals, treatmentsWithBalance } })
  try {
    list = owing(361)
    const { rerender } = open()
    await screen.findByRole('button', { name: 'treatments.payment.whoOwes 361' })

    list = owing(360)
    await act(async () => rerender(<TreatmentsPage />))
    expect(screen.getByRole('button', { name: /whoOwes/ }).textContent).toBe('treatments.payment.whoOwes 360')
  } finally {
    stopTranslating()
  }
})
