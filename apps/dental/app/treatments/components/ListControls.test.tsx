import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PatientBanner } from './ListControls'

const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' }

describe('the treatments of one patient', () => {
  it('says whose they are and how many', () => {
    render(<PatientBanner patient={patient} count={3} />)

    expect(screen.getByText('Ana Prueba')).toBeDefined()
    expect(screen.getByText('(3)')).toBeDefined()
    expect(screen.getByRole('link', { name: 'treatments.viewPatient' }).getAttribute('href')).toBe('/patients?view_id=p1')
  })

  // Without this the list is empty, and it reads as if the clinic had no treatments
  it('says that the patient is not of this clinic, and how to go on', () => {
    render(<PatientBanner patient={undefined} count={0} />)

    expect(screen.getByText('treatments.patientNotHere')).toBeDefined()
    expect(screen.getByRole('link', { name: 'treatments.removeFilter' }).getAttribute('href')).toBe('/treatments')
    expect(screen.queryByRole('link', { name: 'treatments.viewPatient' })).toBeNull()
  })
})
