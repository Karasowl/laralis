import { toClinicDateISO } from '@/lib/date-utils'

interface PatientTreatmentSnapshot {
  patient_id?: string | null
  treatment_date?: string | null
  status?: string | null
}

export function countUniqueCompletedPatientsInRange(
  treatments: PatientTreatmentSnapshot[],
  startDate: string,
  endDate: string
): number {
  return new Set(
    treatments
      .filter((treatment) => {
        const treatmentDate = String(treatment.treatment_date || '')
        return treatment.status === 'completed'
          && treatmentDate >= startDate
          && treatmentDate <= endDate
      })
      .map((treatment) => treatment.patient_id)
      .filter((patientId): patientId is string => Boolean(patientId))
  ).size
}

const dayOf = (treatment: PatientTreatmentSnapshot) => String(treatment.treatment_date || '').slice(0, 10)

/** Times that somebody came. Two treatments done to a person on the same day are one visit. */
export function countCompletedVisits(treatments: PatientTreatmentSnapshot[]): number {
  return new Set(
    treatments
      .filter((treatment) => treatment.status === 'completed' && treatment.patient_id)
      .map((treatment) => `${treatment.patient_id} ${dayOf(treatment)}`)
  ).size
}

export function countCompletedVisitsInRange(
  treatments: PatientTreatmentSnapshot[],
  startDate: string,
  endDate: string
): number {
  return countCompletedVisits(treatments.filter((treatment) => {
    const day = dayOf(treatment)
    return day >= startDate && day <= endDate
  }))
}

/**
 * Day (YYYY-MM-DD) of the first completed treatment of each patient. That is the day the
 * person counts as a new patient, in every screen and for Lara. Who booked and never came
 * is not in the map, nor is a treatment marked as done before its day.
 */
export function firstTreatmentDateByPatient(
  treatments: PatientTreatmentSnapshot[],
  today: string = toClinicDateISO()
): Map<string, string> {
  const firstDates = new Map<string, string>()
  for (const treatment of treatments) {
    const date = dayOf(treatment)
    if (!treatment.patient_id || !date || date > today || treatment.status !== 'completed') continue
    const patientId = String(treatment.patient_id)
    const current = firstDates.get(patientId)
    if (!current || date < current) firstDates.set(patientId, date)
  }
  return firstDates
}
