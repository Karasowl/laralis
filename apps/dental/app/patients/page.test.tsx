import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PatientSaveResult } from '@/hooks/use-patients'
import PatientsPage from './page'

let answer: PatientSaveResult
let loading = false
const drawList = vi.fn()

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/ui/DataTable', () => ({ DataTable: () => { drawList(); return null } }))
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => true }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search),
}))
// What it saves is under test in its own file
vi.mock('./components/PatientDialog', () => ({
  PatientDialog: ({ onCreate }: { onCreate: (patient: object) => void }) => <button onClick={() => onCreate({})}>save new</button>,
}))
vi.mock('@/hooks/use-patients', () => ({
  usePatients: () => ({ patients: [], loading, loadFailed: false, createPatient: async () => answer }),
}))

beforeEach(() => {
  loading = false
  answer = { ok: true, saved: { id: 'p1', first_name: 'María', last_name: 'Núñez', gender: 'female' } as PatientSaveResult['saved'] }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

const saveNewWith = async (address: string) => {
  window.history.replaceState(null, '', `/patients${address}`)
  render(<PatientsPage />)
  const save = await screen.findByText('save new')
  await act(async () => { fireEvent.click(save) })
  return window.location.search
}

describe('the patient who has just been created', () => {
  it.each([
    ['the search of somebody else', '?search=eva&page=2'],
    ['the ones who owe', '?debt=1'],
    ['the other sex', '?sex=male&search=maria'],
  ])('takes away what would hide them: %s', async (_name, address) => {
    expect(await saveNewWith(address)).toBe('')
  })

  it('keeps the search that finds them, and starts at the first page', async () => {
    expect(await saveNewWith('?search=nunez&sex=female&page=3')).toBe('?search=nunez&sex=female')
  })

  it('leaves the list as it is when they were not saved', async () => {
    answer = { ok: false }
    expect(await saveNewWith('?search=eva&page=2')).toBe('?search=eva&page=2')
  })
})

it('opens the form that is asked for before the list is there, and not until then', async () => {
  loading = true
  render(<PatientsPage />)
  await act(async () => {})
  expect(screen.queryByText('save new')).toBeNull()

  fireEvent.click(screen.getByText('patients.addPatient'))
  expect(await screen.findByText('save new')).toBeDefined()
})

it('does not draw the list again when the windows arrive', async () => {
  render(<PatientsPage />)
  const times = drawList.mock.calls.length
  expect(times).toBeGreaterThan(0)
  await screen.findByText('save new')
  expect(drawList).toHaveBeenCalledTimes(times)
})
