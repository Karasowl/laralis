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
  /** The one that the public page showed, and the one that the appointment will have */
  price_cents: number
  /** What the service costs today, null when it is the same */
  current_price_cents: number | null
  created_at: string | null
  /** Its hour already started: it holds nothing, and it can only be rejected */
  is_over: boolean
}

/** A record of the clinic that may be the one of whoever asked, with what tells it from the others */
export interface PatientOption {
  id: string
  name: string
  /** Null for whoever can not see the patients of the clinic */
  phone: string | null
  email: string | null
  /** Without the cancelled ones */
  appointments: number
  /** YYYY-MM-DD, also when it has not come yet */
  last_appointment: string | null
}

/** What somebody has to know before confirming one, as GET /api/bookings/[id] sends it */
export interface RequestCheck {
  /** Anything but 'pending' is an answer that somebody else gave while this one was on screen */
  status: string
  /** Who has that hour. Another request does not stop it: the clinic chooses which one to confirm */
  conflicts: ConflictDetail[]
  /** Not empty when a person has to say which record it goes to: one of these or a new one */
  patients: PatientOption[]
  /** The clinic did not say yet what a minute costs, so the whole appointment would look like profit */
  costs_missing: boolean
}
