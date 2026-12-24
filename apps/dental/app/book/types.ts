import type { BookingRules } from '@/lib/calendar/booking-rules'

export interface PublicService {
  id: string
  name: string
  description: string | null
  price_cents: number
  duration_minutes: number
}

export interface PublicBookingConfig extends BookingRules {
  require_phone?: boolean
  require_notes?: boolean
  welcome_message?: string | null
  confirmation_message?: string | null
}

/** What GET /api/public/clinic/[slug] returns */
export interface PublicClinic {
  id: string
  name: string
  slug: string
  phone: string | null
  address: string | null
  booking_config: PublicBookingConfig
  services: PublicService[]
}
