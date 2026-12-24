import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ListedPatient } from '@/hooks/use-patients'
import { usePatientColumns } from './patient-columns'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const actions = { onView: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onViewTreatments: vi.fn() }

async function menuWith(allowed: Parameters<typeof usePatientColumns>[0]) {
  const { columns } = renderHook(() => usePatientColumns(allowed)).result.current
  const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' } as ListedPatient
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
