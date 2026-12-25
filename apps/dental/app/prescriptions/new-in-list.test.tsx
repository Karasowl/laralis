import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrescriptionSaveResult } from '@/hooks/use-prescriptions'
import type { Prescription } from '@/lib/types'
import PrescriptionsPage from './page'

const prescriptionOf = (id: string, changes: Partial<Prescription> = {}) => ({
  id, prescription_number: id, patient_id: 'p1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Ruiz' },
  prescription_date: '2026-06-10', prescriber_name: 'Dra. Uno', status: 'active', items: [], ...changes,
}) as unknown as Prescription

let answer: PrescriptionSaveResult
/** More than what fits in a page */
const before = Array.from({ length: 60 }, (_, index) => prescriptionOf(`rx-${index}`))

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => true }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
// What it saves is under test in its own file
vi.mock('./components/PrescriptionDialog', () => ({
  PrescriptionDialog: ({ onCreate }: { onCreate: (prescription: object) => void }) => <button onClick={() => onCreate({})}>save new</button>,
}))
vi.mock('@/hooks/use-prescriptions', () => ({
  usePrescriptions: () => ({
    prescriptions: before, loading: false, isRefreshing: false, loadFailed: false, patients: [], createPrescription: async () => answer,
  }),
}))

beforeEach(() => {
  answer = { ok: true, saved: prescriptionOf('new') }
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

const open = (address = '') => {
  window.history.replaceState(null, '', `/prescriptions${address}`)
  render(<PrescriptionsPage />)
}
const saveNew = () => act(async () => { fireEvent.click(screen.getByText('save new')) })

describe('the prescription that has just been created', () => {
  it.each([
    ['another state', '?status=cancelled'],
    ['another patient', '?patient=p2&search=ana'],
    ['another month', '?from=2026-05-01&to=2026-05-31'],
    ['the search of something else', '?search=ibuprofeno'],
  ])('takes away what would hide it: %s', async (_name, address) => {
    open(address)
    await saveNew()
    expect(window.location.search).toBe('')
  })

  it('keeps the filters that show it', async () => {
    open('?status=active&patient=p1&from=2026-06-01&search=ruiz')
    await saveNew()
    expect(window.location.search).toBe('?status=active&patient=p1&from=2026-06-01&search=ruiz')
  })

  it('takes the list to its first page', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: /next ?page/i }))
    expect(screen.queryByText('rx-0')).toBeNull()
    await saveNew()
    expect(screen.getByText('rx-0')).toBeDefined()
  })

  it('leaves the list as it is when it was not saved', async () => {
    answer = { ok: false }
    open('?status=cancelled')
    await saveNew()
    expect(window.location.search).toBe('?status=cancelled')
  })
})
