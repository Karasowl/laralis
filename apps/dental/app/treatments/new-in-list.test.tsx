import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeTreatments } from '@/convex/treatmentList'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import TreatmentsPage from './page'

let answer: SaveResult
const noTotals = summarizeTreatments([])

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => true }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
// What it saves is under test in its own file
vi.mock('./components/TreatmentDialog', () => ({
  TreatmentDialog: ({ onCreate }: { onCreate: (treatment: object) => void }) => <button onClick={() => onCreate({})}>save new</button>,
}))
vi.mock('@/hooks/use-treatments', () => ({
  useTreatments: () => ({
    treatments: [], loading: false, loadFailed: false, loadingOptions: false, readingPatients: false, optionsFailed: false,
    patients: [{ id: 'ana', first_name: 'Ana', last_name: 'Ruiz' }], services: [{ id: 'resin', name: 'Resina' }],
    summary: noTotals, filteredSummary: noTotals, paginationReady: true,
    pagination: { page: 0, pageSize: 50, total: 200, pageCount: 4, truncated: false },
    createTreatment: async () => answer,
  }),
}))

const done = {
  id: 't1', patient_id: 'ana', service_id: 'resin', treatment_date: '2026-06-10', status: 'completed', price_cents: 80000,
  pending_balance_cents: 0,
} as Treatment

beforeEach(() => {
  answer = { ok: true, saved: done }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

const saveNewWith = async (address: string) => {
  window.history.replaceState(null, '', `/treatments${address}`)
  render(<TreatmentsPage />)
  await act(async () => { fireEvent.click(screen.getByText('save new')) })
  return window.location.search
}

describe('what has just been created', () => {
  it.each([
    ['another state', '?status=pending'],
    ['another tab', '?type=appointments&page=2'],
    ['the search of somebody else', '?q=eva&status=completed'],
    ['the list of another patient', '?patient_id=eva'],
  ])('takes away what would hide it: %s', async (_name, address) => {
    expect(await saveNewWith(address)).toBe('')
  })

  it.each([
    ['?status=completed&q=ruiz&page=3', '?status=completed&q=ruiz'],
    ['?patient_id=ana&service=resin', '?patient_id=ana&service=resin'],
  ])('keeps the filters that show it, and starts at the first page: %s', async (address, after) => {
    expect(await saveNewWith(address)).toBe(after)
  })

  it('leaves the list as it is when it was not saved', async () => {
    answer = { ok: false }
    expect(await saveNewWith('?status=pending&page=2')).toBe('?status=pending&page=2')
  })
})
