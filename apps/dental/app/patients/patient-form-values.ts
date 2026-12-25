import { z } from 'zod'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import type { ListedPatient } from '@/hooks/use-patients'
import { withSeen } from '@/lib/patients/changed-meanwhile'
import { zPatientForm, type ZPatientForm } from '@/lib/zod'

interface SameNameAnswer {
  /** The person saw who else has that name, and it is another patient */
  allow_same_name?: boolean
}

export type NewPatient = ZPatientForm & SameNameAnswer

/** Null is how the origin is taken away */
export type PatientChanges = Omit<Partial<ZPatientForm>, 'acquisition_type'> & SameNameAnswer & {
  acquisition_type?: ZPatientForm['acquisition_type'] | null
  /** What the notes may say in the server */
  seen?: Partial<ZPatientForm>[]
}

const ORIGIN_FIELDS = ['acquisition_type', 'campaign_id', 'referred_by_patient_id', 'platform_id'] as const

export function emptyPatientForm(today: string): ZPatientForm {
  return {
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    birth_date: '',
    first_visit_date: today,
    gender: '',
    address: '',
    city: '',
    postal_code: '',
    notes: '',
    referred_by_patient_id: '',
    campaign_id: '',
    platform_id: '',
    acquisition_type: '',
  }
}

/** Whoever books online with a single name has none, and correcting their phone must not make one up */
export const needsLastName = (patient?: ListedPatient) => !patient || Boolean(patient.last_name?.trim())

const withoutLastName = zPatientForm.extend({ last_name: z.string().trim() })

export const patientFormSchema = (patient?: ListedPatient) => (needsLastName(patient) ? zPatientForm : withoutLastName)

function toDateValue(date: string | null | undefined): string {
  const day = date?.slice(0, 10)
  return isCalendarDate(day) ? day : ''
}

/** Form values to edit an existing patient */
export function patientToFormValues(patient: ListedPatient): ZPatientForm {
  return {
    first_name: patient.first_name || '',
    last_name: patient.last_name || '',
    email: patient.email || '',
    phone: patient.phone || '',
    birth_date: toDateValue(patient.birth_date),
    first_visit_date: toDateValue(patient.first_visit_date),
    gender: (patient.gender || '') as ZPatientForm['gender'],
    address: patient.address || '',
    city: patient.city || '',
    postal_code: patient.postal_code || '',
    notes: patient.notes || '',
    referred_by_patient_id: patient.referred_by_patient_id || '',
    campaign_id: patient.campaign_id || '',
    platform_id: patient.platform_id || '',
    // Only the stored value: an inferred one must not be saved unless the user picks it
    acquisition_type: patient.acquisition_type || '',
  }
}

const text = (value: unknown) => String(value ?? '').trim()

const isDifferent = (field: string, values: ZPatientForm, maybeSaved: ZPatientForm[]) =>
  maybeSaved.some((saved) => text(values[field as keyof ZPatientForm]) !== text(saved[field as keyof ZPatientForm]))

/**
 * The errors in what the person changed. An old record may break a rule of today, like a birth date
 * that is still ahead, and that is no reason to refuse another phone.
 */
export function errorsOfChanges<T extends object>(errors: T, values: ZPatientForm, maybeSaved: ZPatientForm[]): T {
  return Object.fromEntries(Object.entries(errors).filter(([field]) => isDifferent(field, values, maybeSaved))) as T
}

const originChanged = (values: ZPatientForm, maybeSaved: ZPatientForm[]) =>
  ORIGIN_FIELDS.some((field) => isDifferent(field, values, maybeSaved))

/** Only what is different from what may be saved, so an edit made meanwhile in another tab is not undone */
export function toPatientChanges(values: ZPatientForm, maybeSaved: ZPatientForm[]): PatientChanges {
  const changed = originChanged(values, maybeSaved)
  const changes = Object.fromEntries(
    Object.entries(values).filter(([field]) =>
      (ORIGIN_FIELDS as readonly string[]).includes(field) ? changed : isDifferent(field, values, maybeSaved))
  )
  const tookOriginAway = changed && ORIGIN_FIELDS.every((field) => !values[field])
  return withSeen({ ...changes, ...(tookOriginAway && { acquisition_type: null }) }, maybeSaved, ['notes'])
}

/** Saying that a patient came from a campaign without saying which one leaves the reports without the answer */
export function isMissingCampaign(values: ZPatientForm, maybeSaved: ZPatientForm[]): boolean {
  return values.acquisition_type === 'campaign' && !values.campaign_id && originChanged(values, maybeSaved)
}
