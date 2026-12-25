/**
 * When a reminder goes out and how it says when the appointment is, on the clock of the clinic. Pure functions.
 */
import { addCalendarDays, clinicMomentToDate, getClinicToday, timeToMinutes } from '@/lib/calendar/clinic-time'

const HOUR_MS = 60 * 60 * 1000
const DEFAULT_HOURS_BEFORE = 24
const NOON = 12 * 60

export interface AppointmentTime {
  treatment_date?: string | null
  treatment_time?: string | null
}

/** An appointment without a time counts as one at noon */
export function appointmentInstant({ treatment_date, treatment_time }: AppointmentTime): Date {
  return clinicMomentToDate({
    date: String(treatment_date).slice(0, 10),
    minutes: timeToMinutes(treatment_time) ?? NOON,
  })
}

/** Zero is a real answer: at the time of the appointment */
export function reminderHours(settings: { reminder_hours_before?: unknown } | null | undefined): number {
  const hours = settings?.reminder_hours_before
  return hours == null || Number.isNaN(Number(hours)) ? DEFAULT_HOURS_BEFORE : Number(hours)
}

export function reminderInstant(appointment: AppointmentTime, hoursBefore: number): Date {
  return new Date(appointmentInstant(appointment).getTime() - hoursBefore * HOUR_MS)
}

export function reminderTypeOf(hoursBefore: number): '24h' | '48h' | '1h' | 'custom' {
  if (hoursBefore === 24) return '24h'
  if (hoursBefore === 48) return '48h'
  return hoursBefore === 1 ? '1h' : 'custom'
}

/** The SMS settings only know two reminders: the one of the day before and the one of the same day */
export function smsReminderEvent(reminderType: unknown): 'reminder_24h' | 'reminder_2h' {
  return reminderType === '1h' ? 'reminder_2h' : 'reminder_24h'
}

/** "hoy", "mañana" or "en 3 días", in the language of the messages that the patients get */
export function dayLabel(date: string, now: Date = new Date()): string {
  const today = getClinicToday(now)
  const day = date.slice(0, 10)
  if (day === today) return 'hoy'
  if (day === addCalendarDays(today, 1)) return 'mañana'
  return `en ${Math.round((Date.parse(day) - Date.parse(today)) / (24 * HOUR_MS))} días`
}
