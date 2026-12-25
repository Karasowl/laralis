import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
} from '@/lib/convex/server'
import { insertNotificationRow, patchNotificationRow } from './rows'
import { reminderHours, reminderInstant, reminderTypeOf, type AppointmentTime } from './reminder-time'

type Appointment = AppointmentTime & { id?: unknown; legacyId?: unknown; patient_id?: unknown; status?: unknown }
type Row = Record<string, any>

const idOf = (row: Row) => String(row.id ?? row.legacyId)

/** Convex has no triggers. These are the ones of migration 61: a reminder for each appointment that is ahead */
async function readReminderHours(clinicId: string): Promise<number | null> {
  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Row | null
  const settings = clinic?.notification_settings
  return settings?.reminder_enabled === true ? reminderHours(settings) : null
}

/** When it has to be reminded, or null when it does not */
function nextReminder(appointment: Appointment, hours: number | null): Date | null {
  if (hours === null || appointment.status !== 'scheduled' || !appointment.treatment_date) return null
  const instant = reminderInstant(appointment, hours)
  return instant.getTime() > Date.now() ? instant : null
}

const pendingReminder = (appointment: Appointment, instant: Date, hours: number) => ({
  patient_id: appointment.patient_id,
  scheduled_for: instant.toISOString(),
  reminder_type: reminderTypeOf(hours),
  status: 'pending',
})

/** For appointments that did not exist. The appointment is already saved, so this never throws */
export async function scheduleReminders(clinicId: string, appointments: Appointment[]): Promise<void> {
  try {
    const ahead = appointments.filter(({ status }) => status === 'scheduled')
    if (ahead.length === 0) return
    const hours = await readReminderHours(clinicId)
    for (const appointment of ahead) {
      const instant = nextReminder(appointment, hours)
      if (!instant || hours === null) continue
      await insertNotificationRow('scheduled_reminders', {
        clinic_id: clinicId,
        treatment_id: idOf(appointment),
        ...pendingReminder(appointment, instant, hours),
      })
    }
  } catch (error) {
    console.warn('[reminders] Could not schedule:', { clinicId, error })
  }
}

/**
 * For an appointment that changed its day, its time or its state. The patient is told about the new one,
 * even when they were already told about the one before. This never throws either.
 */
export async function followReminder(clinicId: string, before: Appointment, after: Appointment): Promise<void> {
  const FIELDS = ['treatment_date', 'treatment_time', 'status'] as const
  if (FIELDS.every((field) => (before[field] ?? null) === (after[field] ?? null))) return
  try {
    const treatmentId = idOf(after)
    const stored = ((await listConvexDocumentsByClinic('scheduled_reminders', clinicId)) as Row[])
      .filter((row) => String(row.treatment_id) === treatmentId)
    const hours = after.status === 'scheduled' ? await readReminderHours(clinicId) : null
    const instant = nextReminder(after, hours)

    if (!instant || hours === null) {
      const now = new Date().toISOString()
      for (const row of stored.filter(({ status }) => status === 'pending')) {
        await patchNotificationRow('scheduled_reminders', idOf(row), { status: 'cancelled', processed_at: now })
      }
      return
    }
    if (stored.length === 0) return scheduleReminders(clinicId, [after])
    const [current, ...repeated] = stored
    await patchNotificationRow('scheduled_reminders', idOf(current), {
      ...pendingReminder(after, instant, hours),
      processed_at: null,
      email_notification_id: null,
      error_message: null,
    })
    for (const row of repeated.filter(({ status }) => status === 'pending')) {
      await patchNotificationRow('scheduled_reminders', idOf(row), { status: 'cancelled' })
    }
  } catch (error) {
    console.warn('[reminders] Could not follow the appointment:', { clinicId, error })
  }
}
