import type { NextRequest } from 'next/server'
import { sendReminderEmail, type AppointmentEmailData } from '@/lib/email/service'
import { getPushNotificationServiceForRequest, isQaNotificationMockRequest } from '@/lib/notifications/qa'
import { appointmentInstant } from '@/lib/notifications/reminder-time'
import { buildEmailRetryMetadata, queueNotificationRetry } from '@/lib/notifications/retry-queue'
import { insertNotificationRow, patchNotificationRow } from '@/lib/notifications/rows'
import type { DueReminder } from './due-reminders'
import { canRemindBySms, sendPatientReminderSms, sendStaffReminderSms, type ReminderDetails } from './reminder-sms'

const HOUR_MS = 60 * 60 * 1000

interface Outcome {
  status: 'sent' | 'failed' | 'cancelled'
  reason?: string
  push?: { attempted: number; sent: number; failed: number; skipped: number }
}

type Settings = Record<string, unknown> | null

const instantOf = ({ treatment_date, treatment_time }: Record<string, any>) => appointmentInstant({ treatment_date, treatment_time })

/** Why nobody has to be told, or null */
function whyNot({ treatment, service, patient, clinic }: DueReminder, now: Date): string | null {
  if (!treatment || !service || !patient || !clinic) return 'The appointment is not there any more'
  if (treatment.status !== 'scheduled') return 'The appointment is not ahead any more'
  if (instantOf(treatment).getTime() < now.getTime()) return 'Appointment already passed'
  if (clinic.notification_settings?.reminder_enabled !== true) return 'Notifications disabled'
  return null
}

async function remindByEmail(request: NextRequest, reminder: DueReminder['reminder'], email: AppointmentEmailData, hoursUntil: number) {
  const metadata = buildEmailRetryMetadata({ kind: 'reminder', emailData: email, hoursUntil }, {
    source: 'send_reminders_cron',
    scheduled_reminder_id: reminder.id,
  })
  const result = isQaNotificationMockRequest(request)
    ? { success: true, messageId: `qa-reminder-${reminder.id}`, error: undefined }
    : await sendReminderEmail(email, hoursUntil)

  // The message is already on its way, or not. What fails from here on can not send it again
  let notificationId: string | null = null
  try {
    const row = await insertNotificationRow('email_notifications', {
      clinic_id: reminder.clinic_id,
      treatment_id: reminder.treatment_id,
      patient_id: reminder.patient_id,
      notification_type: 'reminder',
      recipient_email: email.patientEmail,
      recipient_name: email.patientName,
      subject: 'Recordatorio de cita',
      status: result.success ? 'sent' : 'failed',
      sent_at: result.success ? new Date().toISOString() : null,
      provider_message_id: result.messageId || null,
      error_message: result.error || null,
      metadata,
    })
    notificationId = row.id
  } catch (error) {
    console.error('[cron/send-reminders] Failed to log notification:', error)
  }
  if (notificationId && !result.success) {
    await queueNotificationRetry({
      clinicId: reminder.clinic_id,
      channel: 'email',
      notificationId,
      provider: 'resend',
      reason: 'email_provider_failure',
      errorMessage: result.error || null,
      metadata,
    })
  }
  return { success: result.success, error: result.error, notificationId }
}

async function tellTheTeam(request: NextRequest, reminderId: string, details: ReminderDetails): Promise<Outcome['push']> {
  try {
    return await getPushNotificationServiceForRequest(request).sendNotificationToClinic({
      clinicId: details.clinicId,
      notificationType: 'appointment_reminder',
      payload: {
        title: 'Recordatorio de cita',
        body: `${details.patientName} - ${details.serviceName} el ${details.date}${details.time ? ` a las ${details.time.slice(0, 5)}` : ''}`,
        icon: '/icons/icon-192x192.png',
        url: '/treatments',
        tag: `appointment-reminder-${reminderId}`,
        requireInteraction: true,
      },
    })
  } catch (error) {
    console.warn(`[cron/send-reminders] Push reminder failed for ${reminderId}:`, error)
    return { attempted: 0, sent: 0, failed: 1, skipped: 0 }
  }
}

/** Sends it by every way that the clinic turned on and the patient has. One that arrives is enough */
export async function sendReminder(request: NextRequest, due: DueReminder, now: Date): Promise<Outcome> {
  const { reminder } = due
  const finish = async (outcome: Outcome, notificationId: string | null = null) => {
    await patchNotificationRow('scheduled_reminders', reminder.id, {
      status: outcome.status,
      processed_at: new Date().toISOString(),
      email_notification_id: notificationId,
      error_message: outcome.reason ?? null,
    })
    return outcome
  }

  const reason = whyNot(due, now)
  if (reason) return finish({ status: 'cancelled', reason })

  const { treatment, service, patient, clinic } = due as { [Key in keyof DueReminder]: NonNullable<DueReminder[Key]> }
  const settings = clinic.notification_settings as Settings
  const details: ReminderDetails = {
    clinicId: String(reminder.clinic_id),
    clinicName: clinic.name,
    patientId: patient.id,
    patientName: [patient.first_name, patient.last_name].filter(Boolean).join(' '),
    patientFirstName: patient.first_name,
    patientPhone: patient.phone || null,
    treatmentId: treatment.id,
    serviceName: service.name,
    date: String(treatment.treatment_date).slice(0, 10),
    time: treatment.treatment_time || null,
    reminderType: reminder.reminder_type,
  }
  const byEmail = settings?.email_enabled === true && Boolean(patient.email)
  const bySms = canRemindBySms(settings, details)
  if (!byEmail && !bySms) return finish({ status: 'cancelled', reason: 'No way to reach the patient' })

  // From here on it is nobody else's to send. If this stops halfway, a reminder that is missing is better
  // than one that goes out every 15 minutes
  await patchNotificationRow('scheduled_reminders', reminder.id, { status: 'processing', processed_at: now.toISOString() })

  const hoursUntil = Math.max(1, Math.round((instantOf(treatment).getTime() - now.getTime()) / HOUR_MS))
  const email = byEmail
    ? await remindByEmail(request, reminder, {
        patientName: details.patientName,
        patientEmail: patient.email,
        clinicName: clinic.name,
        clinicPhone: clinic.phone || undefined,
        clinicAddress: clinic.address || undefined,
        serviceName: service.name,
        appointmentDate: details.date,
        appointmentTime: details.time || undefined,
        duration: service.est_minutes,
      }, hoursUntil)
    : null

  const isMock = isQaNotificationMockRequest(request)
  const sms = bySms && !isMock
    ? await sendPatientReminderSms(settings, details).catch((error) => ({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown SMS error',
      }))
    : null
  if (!isMock) await sendStaffReminderSms(settings, details)
  const push = await tellTheTeam(request, reminder.id, details)

  const arrived = Boolean(email?.success || sms?.success || (bySms && isMock))
  const errors = [email?.error, sms?.error].filter(Boolean).join(' / ')
  return finish({ status: arrived ? 'sent' : 'failed', reason: errors || undefined, push }, email?.notificationId)
}
