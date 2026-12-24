import { z } from 'zod'
import { isFullPhone } from '@/lib/patients/phone-numbers'
import type { PublicBookingConfig } from './types'

const isEmail = (value: string) => z.string().email().safeParse(value).success

/** Same limits as POST /api/public/book, so nothing that passes here comes back. Messages are keys */
export function createBookingFormSchema({ require_phone, require_notes }: PublicBookingConfig) {
  return z.object({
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
}

export type BookingFormValues = z.infer<ReturnType<typeof createBookingFormSchema>>
