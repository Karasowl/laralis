import { z } from 'zod'
import { getClinicToday, isCalendarDate } from '@/lib/calendar/clinic-time'
import { canHaveHappened, isPastDay } from './past-day'

/**
 * What a request may write on a patient. A field that comes empty is saved as empty and a
 * field that does not come is left alone: deleting a phone is not the same as not
 * mentioning it. Shared by the API and the form, so both refuse the same things.
 */

export function isBirthDate(value: unknown, today: string = getClinicToday()): value is string {
  return isPastDay(value, today)
}

/** Full years, or null when the birth date is unknown */
export function getAge(birthDate: string | null | undefined, today: string = getClinicToday()): number | null {
  const birth = birthDate?.slice(0, 10)
  if (!isBirthDate(birth, today)) return null
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4))
  return today.slice(5) < birth.slice(5) ? years - 1 : years
}

const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value)

const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(emptyToNull, schema.nullable()).optional()

/** One space between words: a name pasted from a spreadsheet brings tabs */
const name = z.string().transform((value) => value.replace(/\s+/g, ' ').trim()).pipe(z.string().min(1))
const text = z.string().trim()
const date = text.transform((value) => value.slice(0, 10))

const schemaFor = (today: string) =>
  z.object({
    first_name: name,
    last_name: name,
    email: optional(text.email()),
    phone: optional(text),
    birth_date: optional(date.refine((value) => isBirthDate(value, today))),
    first_visit_date: optional(date.refine((value) => canHaveHappened(value, today))),
    acquisition_date: optional(date.refine(isCalendarDate)),
    gender: optional(z.enum(['male', 'female', 'other'])),
    address: optional(text),
    city: optional(text),
    postal_code: optional(text),
    notes: optional(text),
    source_id: optional(text),
    active: z.boolean().optional(),
  })

export type PatientFields = Partial<z.infer<ReturnType<typeof schemaFor>>>

/** The fields to write, or the first one that is not valid. `partial` is for editing */
export function readPatientFields(
  body: Record<string, unknown>,
  { partial = false, today = getClinicToday() }: { partial?: boolean; today?: string } = {}
): { fields: PatientFields } | { problem: string } {
  const schema = schemaFor(today)
  const result = (partial ? schema.partial() : schema).safeParse(body)
  if (!result.success) return { problem: String(result.error.issues[0].path[0] ?? 'body') }
  return { fields: result.data }
}
