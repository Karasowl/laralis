import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ListedPatient } from '@/hooks/use-patients'
import { translatePage } from '@/lib/patients/translated-page'
import { usePatientColumns } from './patient-columns'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const actions = { onView: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onViewTreatments: vi.fn() }

const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' } as ListedPatient

async function menuWith(allowed: Parameters<typeof usePatientColumns>[0]) {
  const { columns } = renderHook(() => usePatientColumns(allowed)).result.current
  render(<>{columns.find(({ key }) => key === 'actions')?.render?.(undefined, patient, 0)}</>)
  fireEvent.keyDown(screen.getByRole('button', { name: 'common.actions' }), { key: 'Enter' })
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
}

describe('the menu of a patient', () => {
  it('has everything for whoever has all the permissions', async () => {
    expect(await menuWith(actions)).toEqual([
      'patients.patient_details', 'patients.treatment_history', 'common.edit', 'common.delete',
    ])
  })

  it('does not offer to delete to whoever may only edit', async () => {
    expect(await menuWith({ ...actions, onDelete: undefined })).toEqual([
      'patients.patient_details', 'patients.treatment_history', 'common.edit',
    ])
  })

  it('only shows the details to whoever may only look at patients', async () => {
    expect(await menuWith({ onView: actions.onView })).toEqual(['patients.patient_details'])
  })
})

const nameOf = (activity: object) => {
  const { columns } = renderHook(() => usePatientColumns(actions)).result.current
  return <>{columns.find(({ key }) => key === 'name')?.render?.(undefined, { ...patient, activity } as ListedPatient, 0)}</>
}

it('says what a patient owes, and apart what the appointments will be', () => {
  const { container, rerender } = render(nameOf({ balance_cents: 30000, booked_cents: 200000 }))
  expect(container.textContent).toBe('Ana PruebapendingBalance.label: $300.00inAppointments')

  rerender(nameOf({ balance_cents: 0, booked_cents: 200000 }))
  expect(container.textContent).toBe('Ana PruebainAppointments')

  rerender(nameOf({ balance_cents: 0, booked_cents: 0 }))
  expect(container.textContent).toBe('Ana Prueba')
})

// After a payment the list went on saying what was owed before
it('shows what a patient owes now with the page translated by the browser', async () => {
  const { columns } = renderHook(() => usePatientColumns(actions)).result.current
  const nameOwing = (balance_cents: number) => (
    <>{columns.find(({ key }) => key === 'name')?.render?.(undefined, { ...patient, activity: { balance_cents } } as ListedPatient, 0)}</>
  )
  const stopTranslating = translatePage()
  try {
    const { rerender } = render(nameOwing(80000))
    // The browser translates what is new right after it is painted
    await act(async () => {})
    rerender(nameOwing(30000))

    expect(screen.getByText('$300.00')).toBeDefined()
    expect(screen.queryByText('$800.00')).toBeNull()
  } finally {
    stopTranslating()
  }
})
