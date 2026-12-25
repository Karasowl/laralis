import { z } from 'zod'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { withSeen } from '@/lib/patients/changed-meanwhile'
import { isPastDay } from '@/lib/patients/past-day'
import type { Prescription, PrescriptionItem } from '@/lib/types'
import { getLocalDateISO } from '@/lib/utils'
import { sortedMedications } from './prescription-list'

// Every message is a translation key. The limits are the ones of the API, to say it before saving
const text = z.string().trim()
const requiredText = (max: number, message: string) => text.min(1, message).max(max, 'prescriptions.errors.too_long')

const medicationSchema = z.object({
  /** Link to the medications catalog, for the ones that came from it */
  medication_id: z.string().nullable(),
  medication_name: requiredText(255, 'prescriptions.errors.medication_name_required'),
  medication_strength: text,
  medication_form: text,
  dosage: requiredText(100, 'prescriptions.errors.dosage_required'),
  frequency: requiredText(100, 'prescriptions.errors.frequency_required'),
  duration: text,
  quantity: text,
  instructions: text,
})

/** The day of a prescription, as the form has it */
export const savedDay = (prescription: Pick<Prescription, 'prescription_date'>) =>
  read(prescription.prescription_date).slice(0, 10)

/** `saved` is the day it already had. An old one may be ahead, and that is no reason to refuse another diagnosis */
const prescriptionDay = (saved?: string) => {
  const isToCome = (day: string) => isCalendarDate(day) && day !== saved && !isPastDay(day, getLocalDateISO())
  return z.string()
    .refine(isCalendarDate, 'prescriptions.errors.date_invalid')
    .refine((day) => !isToCome(day), 'prescriptions.errors.date_in_future')
}

export const prescriptionFormSchema = (saved?: string) => z
  .object({
    patient_id: z.string().min(1, 'prescriptions.errors.patient_required'),
    prescription_date: prescriptionDay(saved),
    prescriber_name: requiredText(255, 'prescriptions.errors.prescriber_required'),
    prescriber_license: text,
    prescriber_specialty: text,
    diagnosis: text,
    valid_until: z.string().refine((value) => value === '' || isCalendarDate(value), 'prescriptions.errors.date_invalid'),
    notes: text,
    items: z.array(medicationSchema).min(1, 'prescriptions.errors.items_required'),
  })
  .superRefine((values, context) => {
    if (values.valid_until && values.valid_until < values.prescription_date) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['valid_until'],
        message: 'prescriptions.errors.valid_until_before_date',
      })
    }
  })

export type PrescriptionFormData = z.infer<ReturnType<typeof prescriptionFormSchema>>
export type MedicationFormData = PrescriptionFormData['items'][number]

export const emptyMedication = (): MedicationFormData => ({
  medication_id: null,
  medication_name: '',
  medication_strength: '',
  medication_form: '',
  dosage: '',
  frequency: '',
  duration: '',
  quantity: '',
  instructions: '',
})

export const emptyPrescriptionForm = (today: string): PrescriptionFormData => ({
  patient_id: '',
  prescription_date: today,
  prescriber_name: '',
  prescriber_license: '',
  prescriber_specialty: '',
  diagnosis: '',
  valid_until: '',
  notes: '',
  items: [emptyMedication()],
})

/** What is saved can be missing, and an input needs a text */
const read = (value: string | null | undefined) => (value ?? '').trim()

export const toFormMedication = (item: PrescriptionItem): MedicationFormData => ({
  medication_id: item.medication_id ?? null,
  medication_name: read(item.medication_name),
  medication_strength: read(item.medication_strength),
  medication_form: read(item.medication_form),
  dosage: read(item.dosage),
  frequency: read(item.frequency),
  duration: read(item.duration),
  quantity: read(item.quantity),
  instructions: read(item.instructions),
})

export function prescriptionToFormValues(prescription: Prescription): PrescriptionFormData {
  const items = sortedMedications(prescription).map(toFormMedication)
  return {
    patient_id: prescription.patient_id,
    prescription_date: savedDay(prescription),
    prescriber_name: read(prescription.prescriber_name),
    prescriber_license: read(prescription.prescriber_license),
    prescriber_specialty: read(prescription.prescriber_specialty),
    diagnosis: read(prescription.diagnosis),
    valid_until: read(prescription.valid_until).slice(0, 10),
    notes: read(prescription.notes),
    items: items.length > 0 ? items : [emptyMedication()],
  }
}

export type PrescriptionChanges = Partial<PrescriptionFormData> & {
  /** What the texts and the medicines to change may say in the server */
  seen?: Partial<PrescriptionFormData>[]
}

/** Only what is different from what may be saved. A blank text empties what was there */
export function toUpdatePayload(values: PrescriptionFormData, maybeSaved: PrescriptionFormData[]): PrescriptionChanges {
  const changes: PrescriptionChanges = Object.fromEntries(
    Object.entries(values).filter(([field, value]) =>
      maybeSaved.some((saved) => JSON.stringify(value) !== JSON.stringify(saved[field as keyof PrescriptionFormData])))
  )
  if (changes.items) {
    const saved = maybeSaved.flatMap(({ items }) => items)
    changes.items = changes.items.map((item) => keepCatalogLink(item, saved))
  }
  return withSeen(changes, maybeSaved, ['diagnosis', 'notes', 'items'], ['patient_id'])
}

/** Another name is another medication, so it cannot stay linked to the one of the catalog */
function keepCatalogLink(item: MedicationFormData, saved: MedicationFormData[]): MedicationFormData {
  const isTheSame = saved.some(({ medication_id, medication_name }) =>
    medication_id === item.medication_id && medication_name === item.medication_name)
  return isTheSame ? item : { ...item, medication_id: null }
}
