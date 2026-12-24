import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { translatePage } from '@/lib/patients/translated-page'
import type { Prescription } from '@/lib/types'
import { emptyMedication, emptyPrescriptionForm, type PrescriptionFormData } from '../prescription-form-values'
import { NO_FILTERS } from '../prescription-list'
import { MedicationFields } from './MedicationFields'
import { PrescriptionFilters } from './PrescriptionFilters'
import { PrescriptionView } from './PrescriptionView'

/** The browser translates what is new right after it is painted */
const step = (action: () => void) => act(async () => action())

let stopTranslating: () => void
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  stopTranslating = translatePage()
})
afterEach(() => stopTranslating())

// Opening the list, or choosing in it, took the whole screen away
it('the filter of the state changes with the page translated by the browser', async () => {
  function Filters() {
    const [filters, setFilters] = useState(NO_FILTERS)
    const patients = { options: [], loading: false, failed: false, reload: vi.fn() }
    return <PrescriptionFilters filters={filters} onFiltersChange={setFilters} patients={patients} />
  }
  render(<Filters />)
  const state = screen.getByRole('combobox', { name: 'filters.status' })

  for (const name of ['status.active', 'filters.all']) {
    await step(() => fireEvent.keyDown(state, { key: 'Enter' }))
    await step(() => fireEvent.keyDown(screen.getByRole('option', { name }), { key: 'Enter' }))
    expect(state.textContent).toBe(name)
  }
})

it('the detail that is open says what changed with the page translated by the browser', async () => {
  const medication = { id: 'i1', medication_name: 'Amoxicilina', medication_strength: '500 mg', quantity: '21' }
  const saved = {
    id: 'rx-1', prescription_number: '2026-00001', prescription_date: '2026-12-01', status: 'active',
    prescriber_name: 'Dra. Uno', prescriber_specialty: 'Endodoncia', prescriber_license: '111', items: [medication],
  }
  const corrected = {
    ...saved, prescriber_name: 'Dra. Dos', prescriber_license: '222',
    items: [{ ...medication, medication_strength: '875 mg', quantity: '14' }],
  }
  const viewOf = (prescription: unknown) => <PrescriptionView prescription={prescription as Prescription} onClose={vi.fn()} />
  const { rerender } = render(viewOf(saved))
  await step(() => rerender(viewOf(corrected)))

  const text = screen.getByRole('dialog').textContent
  expect(text).toContain('Dra. DosEndodoncia')
  expect(text).toContain('fields.license: 222')
  expect(text).toContain('1. Amoxicilina 875 mg')
  expect(text).toContain('fields.quantity: 14')
})

it('the medications count again with the page translated by the browser', async () => {
  function Medications() {
    const items = [emptyMedication(), emptyMedication()]
    const form = useForm<PrescriptionFormData>({ defaultValues: { ...emptyPrescriptionForm('2026-12-01'), items } })
    return <MedicationFields form={form} errorText={() => undefined} />
  }
  render(<Medications />)
  await step(() => fireEvent.click(screen.getAllByRole('button', { name: 'actions.remove_medication' })[0]))

  expect(screen.getByRole('group').textContent).toContain('fields.medication 1')
})
