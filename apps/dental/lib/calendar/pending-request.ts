import type { ConflictDetail } from './conflict-detection'

/** A request from the public page that nobody answered, as GET /api/bookings?status=pending sends it */
export interface PendingRequest {
  id: string
  status: 'pending'
  patient_name: string
  /** Null for whoever can not see the patients of the clinic */
  patient_phone: string | null
  patient_email: string | null
  patient_notes: string | null
  /** YYYY-MM-DD */
  requested_date: string
  /** HH:MM */
  requested_time: string
  minutes: number
  service_name: string | null
  price_cents: number
  created_at: string | null
  /** Its hour already started: it holds nothing, and it can only be rejected */
  is_over: boolean
}

/** What somebody has to know before confirming one, as GET /api/bookings/[id] sends it */
export interface RequestCheck {
  /** Anything but 'pending' is an answer that somebody else gave while this one was on screen */
  status: string
  /** Who has that hour. Another request does not stop it: the clinic chooses which one to confirm */
  conflicts: ConflictDetail[]
}
