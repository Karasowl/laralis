import { describe, expect, it } from 'vitest'
import { countUniqueCompletedPatientsInRange, firstTreatmentDateByPatient } from './patient-metrics'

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

describe('firstTreatmentDateByPatient', () => {
  it('keeps the earliest treatment that was not cancelled', () => {
    const dates = firstTreatmentDateByPatient([
      { patient_id: 'p-1', treatment_date: '2026-07-20', status: 'completed' },
      { patient_id: 'p-1', treatment_date: '2026-07-03', status: 'completed' },
      { patient_id: 'p-1', treatment_date: '2026-01-15', status: 'cancelled' },
      { patient_id: 'p-2', treatment_date: '2026-08-01T10:00:00.000Z', status: 'scheduled' },
      { patient_id: 'p-3', treatment_date: '2026-02-01', status: 'cancelled' },
      { patient_id: null, treatment_date: '2026-02-01', status: 'completed' },
      { patient_id: 'p-4', treatment_date: null, status: 'completed' },
    ], '2026-08-31')

    expect(Object.fromEntries(dates)).toEqual({ 'p-1': '2026-07-03', 'p-2': '2026-08-01' })
  })
  it('waits until the day of the first appointment to call someone a new patient', () => {
    const treatments = [
      { patient_id: 'p-1', treatment_date: '2026-12-28', status: 'scheduled' },
      { patient_id: 'p-2', treatment_date: '2026-12-10', status: 'completed' },
      { patient_id: 'p-2', treatment_date: '2026-12-29', status: 'scheduled' },
    ]

    expect(Object.fromEntries(firstTreatmentDateByPatient(treatments, '2026-12-23'))).toEqual({ 'p-2': '2026-12-10' })
    expect(firstTreatmentDateByPatient(treatments, '2026-12-28').get('p-1')).toBe('2026-12-28')
  })
})
