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

/**
 * Day (YYYY-MM-DD) of the first treatment of each patient that was not cancelled.
 * That is the day the person counts as a new patient, in every screen. Patients
 * without treatments, or with an appointment that has not come yet, are not in the map.
 */
export function firstTreatmentDateByPatient(
  treatments: PatientTreatmentSnapshot[],
  today: string = toClinicDateISO()
): Map<string, string> {
  const firstDates = new Map<string, string>()
  for (const treatment of treatments) {
    const date = String(treatment.treatment_date || '').slice(0, 10)
    if (!treatment.patient_id || !date || date > today || treatment.status === 'cancelled') continue
    const patientId = String(treatment.patient_id)
    const current = firstDates.get(patientId)
    if (!current || date < current) firstDates.set(patientId, date)
  }
  return firstDates
}
