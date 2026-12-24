import { z } from 'zod'
import { isFullPhone } from '@/lib/patients/phone-numbers'
import type { PublicBookingConfig } from './types'

const isEmail = (value: string) => z.string().email().safeParse(value).success

/** It is about the two fields, and stays in the first one */
export const CONTACT_REQUIRED = 'booking.errors.contactRequired'

/** Same limits as POST /api/public/book, so nothing that passes here comes back. Messages are keys */
export function createBookingFormSchema({ require_phone, require_notes }: PublicBookingConfig) {
  const fields = z.object({
    name: z.string().trim().min(2, 'booking.errors.nameRequired').max(255, 'booking.errors.nameTooLong'),
    email: z.string().trim().refine((value) => !value || isEmail(value), 'booking.errors.emailInvalid'),
    phone: z
      .string()
      .trim()
      .refine((value) => value || !require_phone, 'booking.errors.phoneRequired')
      .refine((value) => !value || (value.length <= 50 && isFullPhone(value)), 'booking.errors.phoneInvalid'),
    notes: z
      .string()
      .trim()
      .max(1000, 'booking.errors.notesTooLong')
      .refine((value) => value || !require_notes, 'booking.errors.notesRequired'),
  })
  // Without any of them the clinic would have no way to answer
  return fields.refine(({ email, phone }) => require_phone || email || phone, { path: ['email'], message: CONTACT_REQUIRED })
}

export type BookingFormValues = z.infer<ReturnType<typeof createBookingFormSchema>>
