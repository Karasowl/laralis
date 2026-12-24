import type { NextResponse } from 'next/server'
import { z } from 'zod'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { prescriptionError } from './errors'
import { endsBeforeItStarts, pick, type Row } from './prescription-rules'

const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value)

/** Left empty or not sent is the same thing on a new prescription */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(emptyToNull, schema.nullish()).transform((value) => value ?? null)

const text = z.string().trim()
const id = z.string().uuid()
const date = z.string().refine(isCalendarDate)

const itemSchema = z.object({
  medication_id: optional(id),
  medication_name: text.min(1).max(255),
  medication_strength: optional(text),
  medication_form: optional(text),
  dosage: text.min(1).max(100),
  frequency: text.min(1).max(100),
  duration: optional(text),
  quantity: optional(text),
  instructions: optional(text),
})

const prescriptionSchema = z.object({
  patient_id: id,
  treatment_id: optional(id),
  prescription_date: date,
  prescriber_name: text.min(1).max(255),
  prescriber_license: optional(text),
  prescriber_specialty: optional(text),
  diagnosis: optional(text),
  valid_until: optional(date),
  notes: optional(text),
  pharmacy_notes: optional(text),
  items: z.array(itemSchema).min(1),
})

// What does not come is left alone, what comes empty is cleared
const changesSchema = prescriptionSchema
  .partial()
  .extend({
    status: z.enum(['active', 'cancelled', 'expired', 'dispensed']).optional(),
    /** When the prescription on screen was last changed. It goes with the medicines */
    expected_updated_at: z.string().nullish(),
  })

export type PrescriptionItemFields = z.infer<typeof itemSchema>
export type PrescriptionFields = Omit<z.infer<typeof prescriptionSchema>, 'items'>
export type PrescriptionChanges = Omit<z.infer<typeof changesSchema>, 'items' | 'expected_updated_at'>

const ITEM_FIELDS = Object.keys(itemSchema.shape)

/** Whether those medicines are the ones already saved, with everything they say */
export function areSameItems(saved: Row[], items: PrescriptionItemFields[]): boolean {
  const contentOf = (rows: Row[]) => JSON.stringify(rows.map((row) => pick(row, ITEM_FIELDS)))
  return contentOf(saved) === contentOf(items)
}

function read<T extends z.ZodTypeAny>(schema: T, body: unknown): { data: z.infer<T> } | { invalid: NextResponse } {
  const result = schema.safeParse(body)
  if (result.success) return { data: result.data }

  const field = result.error.issues[0].path.join('.')
  if (field === 'items') return { invalid: prescriptionError(400, 'items_required', 'At least one medication is required') }
  return { invalid: prescriptionError(400, 'invalid_data', `Invalid value in ${field || 'the request'}`, { field }) }
}

/** What a request writes on a new prescription, or the reply that says which field is not valid */
export function readPrescription(body: unknown) {
  const result = read(prescriptionSchema, body)
  return 'data' in result && endsBeforeItStarts(result.data) ? { invalid: validUntilBeforeDate() } : result
}

/** The same for editing, where everything is optional */
export const readPrescriptionChanges = (body: unknown) => read(changesSchema, body)

export function validUntilBeforeDate(): NextResponse {
  return prescriptionError(400, 'valid_until_before_date', 'valid_until is earlier than prescription_date', {
    field: 'valid_until',
  })
}
