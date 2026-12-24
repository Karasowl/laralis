import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeTreatments } from '@/convex/treatmentList'
import type { Patient, Treatment, useTreatments } from '@/hooks/use-treatments'
import TreatmentsPage from './page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => true }))
vi.mock('@/components/ui/select-with-create', () => ({ SelectWithCreate: () => null }))
vi.mock('@/hooks/use-treatments', () => ({ useTreatments: () => list }))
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

const open = (query = '') => {
  window.history.replaceState(null, '', `/treatments${query}`)
  return render(<TreatmentsPage />)
}

beforeEach(() => {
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
