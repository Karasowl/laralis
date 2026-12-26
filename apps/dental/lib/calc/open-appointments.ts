/** Appointments whose day went by and that nobody marked as done or as cancelled. */
import { isCancelledStatus } from './treatment-money'

interface Appointment {
  status?: string | null
  treatment_date?: string | null
  price_cents?: number | null
  amount_paid_cents?: number | null
  is_paid?: boolean | null
  is_refunded?: boolean | null
}

export interface OpenAppointments {
  count: number
  /** What those patients already paid. It is not income until the appointment is marked as done. */
  collected_cents: number
}

/** `today` is the day of the clinic, and its own appointments can still happen. */
export const isOpenPast = ({ status, treatment_date, is_refunded }: Appointment, today: string) =>
  status !== 'completed' && !isCancelledStatus(status) && status !== 'no_show' && is_refunded !== true
  && Boolean(treatment_date) && String(treatment_date).slice(0, 10) < today

export function openPastAppointments(appointments: Appointment[], today: string): OpenAppointments {
  const open = appointments.filter(appointment => isOpenPast(appointment, today))

  return {
    count: open.length,
    collected_cents: open.reduce((sum, { price_cents, amount_paid_cents, is_paid }) => {
      const price = Math.max(0, Number(price_cents) || 0)
      const paid = Math.max(0, Number(amount_paid_cents) || 0)
      return sum + (paid > 0 ? Math.min(paid, price) : is_paid ? price : 0)
    }, 0),
  }
}
