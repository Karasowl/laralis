import type { ComponentProps } from 'react'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translatePage } from '@/lib/patients/translated-page'
import { PatientBanner, TreatmentTabs } from './ListControls'

let requests: object[] | undefined
vi.mock('../calendar/use-booking-requests', () => ({ useBookingRequests: () => ({ requests }) }))

const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' }

// Nobody finds the requests of the public page if the way to the calendar does not say that they are there
it.each([
  ['nobody waits', [], 'treatments.views.calendar'],
  ['they are still loading', undefined, 'treatments.views.calendar'],
  ['somebody waits for an answer', [{}, {}, {}], 'treatments.views.calendarWaiting'],
])('says on the way to the calendar when %s', (_name, waiting, says) => {
  requests = waiting
  render(<TreatmentTabs type="all" onTypeChange={vi.fn()} />)

  expect(screen.getByRole('link').textContent).toBe(says)
  expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([
    'treatments.tabs.all', 'treatments.tabs.appointments', 'treatments.tabs.treatments',
  ])
})

describe('the treatments of one patient', () => {
  it('says whose they are and how many', () => {
    render(<PatientBanner patient={patient} isNotHere={false} count={3} />)

    expect(screen.getByText('Ana Prueba')).toBeDefined()
    expect(screen.getByText('(3)')).toBeDefined()
    expect(screen.getByRole('link', { name: 'treatments.viewPatient' }).getAttribute('href')).toBe('/patients?view_id=p1')
  })

  // Without this the list is empty, and it reads as if the clinic had no treatments
  it('says that the patient is not of this clinic, and how to go on', () => {
    render(<PatientBanner patient={undefined} isNotHere count={0} />)

    expect(screen.getByText('treatments.patientNotHere')).toBeDefined()
    expect(screen.getByRole('link', { name: 'treatments.removeFilter' }).getAttribute('href')).toBe('/treatments')
    expect(screen.queryByRole('link', { name: 'treatments.viewPatient' })).toBeNull()
  })

  // Without this what one patient paid reads as the income of the whole clinic
  it('says that they are of a single patient while nobody knows who, and how to see the rest', () => {
    render(<PatientBanner patient={undefined} isNotHere={false} count={3} />)

    expect(screen.getByText('treatments.showingOnePatient')).toBeDefined()
    expect(screen.getByRole('link', { name: 'treatments.removeFilter' }).getAttribute('href')).toBe('/treatments')
    expect(screen.queryByRole('link', { name: 'treatments.viewPatient' })).toBeNull()
  })

  // A text that was loose took the whole screen away when it had to go, and the old count stayed
  it('goes from one thing to the other with the page translated by the browser', async () => {
    const stopTranslating = translatePage()
    try {
      const { container, rerender } = render(<PatientBanner patient={undefined} isNotHere={false} count={undefined} />)
      const saysWith = async (props: ComponentProps<typeof PatientBanner>) => {
        await act(async () => rerender(<PatientBanner {...props} />))
        return container.querySelector('p')?.textContent
      }

      expect(await saysWith({ patient, isNotHere: false, count: 3 })).toBe('treatments.showingTreatmentsFor Ana Prueba (3)')
      expect(await saysWith({ patient, isNotHere: false, count: 4 })).toBe('treatments.showingTreatmentsFor Ana Prueba (4)')
      expect(await saysWith({ patient: undefined, isNotHere: true, count: 0 })).toBe('treatments.patientNotHere')
      expect(await saysWith({ patient: undefined, isNotHere: false, count: 0 })).toBe('treatments.showingOnePatient')
      expect(await saysWith({ patient, isNotHere: false, count: 4 })).toBe('treatments.showingTreatmentsFor Ana Prueba (4)')
    } finally {
      stopTranslating()
    }
  })
})
