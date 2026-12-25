import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeTreatments } from '@/convex/treatmentList'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import TreatmentsPage from './page'

const row = (changes: object = {}) => ({
  id: 't1', patient_id: 'ana', service_id: 'root', treatment_date: '2026-06-10', status: 'pending', price_cents: 80000,
  pending_balance_cents: 0, ...changes,
}) as Treatment
const noTotals = summarizeTreatments([])
let before: Treatment
let answer: SaveResult
let changes: object
let asked: string[]
let missingPermissions: string[]

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => (name: string) => !missingPermissions.includes(name) }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
// What they save is under test in their own files
vi.mock('./components/TreatmentDialog', () => ({
  TreatmentDialog: ({ onCreate, onUpdate }: { onCreate: (treatment: object) => void; onUpdate: (id: string, treatment: object) => void }) => <>
    <button onClick={() => onCreate(changes)}>save new</button>
    <button onClick={() => onUpdate('t1', changes)}>save changes</button>
  </>,
}))
vi.mock('@/hooks/use-treatments', () => ({
  useTreatments: () => ({
    treatments: [before], loading: false, loadFailed: false, loadingOptions: false, readingPatients: false, optionsFailed: false,
    patients: [{ id: 'ana', first_name: 'Ana', last_name: 'Ruiz' }], services: [{ id: 'root', name: 'Conducto' }],
    summary: noTotals, filteredSummary: noTotals, paginationReady: true,
    pagination: { page: 0, pageSize: 50, total: 1, pageCount: 1, truncated: false },
    createTreatment: async () => answer, updateTreatment: async () => answer,
  }),
}))

beforeEach(() => {
  before = row()
  answer = { ok: true, saved: row({ status: 'completed' }), savedIds: ['t1', 't2'] }
  changes = { status: 'completed' }
  asked = []
  missingPermissions = []
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    if (!address.includes('outside-work')) return Response.json({ data: [] })
    asked.push(address)
    return Response.json({ data: { total_cents: 120_000, items: [{
      treatment_id: 't1', supply_id: 'endo', name: 'Endodoncia', service_name: 'Conducto', date: '2026-06-10', expected_cents: 120_000, missing_cents: 120_000,
    }] } })
  }))
})
afterEach(() => vi.unstubAllGlobals())

const press = async (name: string) => {
  render(<TreatmentsPage />)
  await act(async () => { fireEvent.click(screen.getByText(name)) })
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
}

describe('the payment to the specialist, right after the treatment', () => {
  it('is asked for when it gets done', async () => {
    await press('save changes')
    expect(asked[0]).toContain('treatment_id=t1')
    expect(screen.getByRole('dialog', { name: 'question' })).toBeTruthy()
  })

  it('is asked for all the new ones that were already done', async () => {
    await press('save new')
    expect(asked[0]).toContain('treatment_id=t1&treatment_id=t2')
  })

  it.each([
    ['it was done before', () => { before = row({ status: 'completed' }) }],
    ['it is still pending', () => { answer = { ok: true, saved: row() } }],
    ['it was not saved', () => { answer = { ok: false } }],
    ['the person does not write expenses', () => { missingPermissions = ['expenses.create'] }],
  ])('is not asked for when %s', async (_why, prepare) => {
    prepare()
    await press('save changes')
    expect(asked).toEqual([])
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
