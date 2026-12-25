import { describe, expect, it } from 'vitest'
import { countCompletedVisitsInRange, countUniqueCompletedPatientsInRange, firstTreatmentDateByPatient } from './patient-metrics'

describe('countUniqueCompletedPatientsInRange', () => {
  it('counts each attended patient once in the selected period', () => {
    const treatments = [
      { patient_id: 'patient-1', treatment_date: '2026-07-03', status: 'completed' },
      { patient_id: 'patient-1', treatment_date: '2026-07-20', status: 'completed' },
      { patient_id: 'patient-2', treatment_date: '2026-07-31', status: 'completed' },
      { patient_id: 'patient-3', treatment_date: '2026-08-01', status: 'completed' },
      { patient_id: 'patient-4', treatment_date: '2026-07-10', status: 'pending' },
    ]

    expect(countUniqueCompletedPatientsInRange(
      treatments,
      '2026-07-01',
      '2026-07-31'
    )).toBe(2)
  })
})

describe('countCompletedVisitsInRange', () => {
  const came = (patient_id: string | null, treatment_date: string, status = 'completed') => ({ patient_id, treatment_date, status })

  it('counts each day that a person came', () => {
    // Ana came five times and Beto once
    const treatments = [
      ...['01', '03', '10', '20', '31'].map((day) => came('ana', `2026-07-${day}`)),
      came('beto', '2026-07-03'),
    ]
    expect(countCompletedVisitsInRange(treatments, '2026-07-01', '2026-07-31')).toBe(6)
  })

  it('counts once two treatments done to a person on the same day', () => {
    const treatments = [came('ana', '2026-07-03'), came('ana', '2026-07-03T16:30:00.000Z'), came('beto', '2026-07-03')]
    expect(countCompletedVisitsInRange(treatments, '2026-07-01', '2026-07-31')).toBe(2)
  })

  it('leaves out who did not come and what is out of the period', () => {
    const treatments = [
      came('ana', '2026-07-03', 'scheduled'),
      came('ana', '2026-07-04', 'cancelled'),
      came('beto', '2026-06-30'),
      came('beto', '2026-08-01'),
      came(null, '2026-07-05'),
      came('carla', '2026-07-31T09:00:00.000Z'),
    ]
    expect(countCompletedVisitsInRange(treatments, '2026-07-01', '2026-07-31')).toBe(1)
  })
})

describe('firstTreatmentDateByPatient', () => {
  it('counts a person as new on the day of the first completed treatment', () => {
    const dates = firstTreatmentDateByPatient([
      { patient_id: 'p-1', treatment_date: '2026-12-10', status: 'completed' },
      { patient_id: 'p-1', treatment_date: '2026-05-03T10:00:00.000Z', status: 'completed' },
      { patient_id: 'p-1', treatment_date: '2026-01-15', status: 'cancelled' },
      // An appointment that nobody came to does not move the day
      { patient_id: 'p-1', treatment_date: '2026-04-30', status: 'scheduled' },
      { patient_id: null, treatment_date: '2026-02-01', status: 'completed' },
      { patient_id: 'p-2', treatment_date: null, status: 'completed' },
    ], '2026-12-31')

    expect(Object.fromEntries(dates)).toEqual({ 'p-1': '2026-05-03' })
  })

  it('does not count who booked and never came', () => {
    const states = ['scheduled', 'pending', 'in_progress', 'cancelled', null]
    const treatments = states.map((status, index) => ({ patient_id: `p-${index}`, treatment_date: '2026-12-10', status }))

    expect(firstTreatmentDateByPatient(treatments, '2026-12-31').size).toBe(0)
  })

  it('does not count someone before the day that was written, also when it is marked as done', () => {
    const early = [{ patient_id: 'p-1', treatment_date: '2026-12-28', status: 'completed' }]

    expect(firstTreatmentDateByPatient(early, '2026-12-23').size).toBe(0)
    expect(firstTreatmentDateByPatient(early, '2026-12-28').get('p-1')).toBe('2026-12-28')
  })
})
