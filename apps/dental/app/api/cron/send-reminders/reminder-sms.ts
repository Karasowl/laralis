import { formatPhoneNumber, getSMSConfigFromSettings, isEventEnabled, sendSMS } from '@/lib/sms/service'
import { dayLabel, smsReminderEvent } from '@/lib/notifications/reminder-time'
import type { SMSConfig } from '@/lib/sms/types'

export interface ReminderDetails {
  clinicId: string
  clinicName: string
  patientId: string
  patientName: string
  patientFirstName: string
  patientPhone: string | null
  treatmentId: string
  serviceName: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM, or null when nobody chose one */
  time: string | null
  reminderType: string
}

function formatDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
}

function formatTime(time: string): string {
  const [hours, minutes] = time.split(':')
  const hour = Number(hours)
  return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? 'PM' : 'AM'}`
}

const whenText = ({ date, time }: ReminderDetails) => `Fecha: ${formatDate(date)}${time ? ` a las ${formatTime(time)}` : ''}.`

const patientMessage = (details: ReminderDetails) =>
  `Hola ${details.patientFirstName}, te recordamos tu cita ${dayLabel(details.date)} en ${details.clinicName}. ` +
  `Servicio: ${details.serviceName}. ${whenText(details)} ¡Te esperamos!`

const staffMessage = (details: ReminderDetails) =>
  `[${details.clinicName}] Recordatorio ${dayLabel(details.date)}: Paciente: ${details.patientName}.` +
  `${details.patientPhone ? ` Tel: ${details.patientPhone}` : ''} Servicio: ${details.serviceName}. ${whenText(details)}`

/** Whether the clinic asked for this patient to be reminded by SMS */
export function canRemindBySms(settings: Record<string, unknown> | null, details: Pick<ReminderDetails, 'patientPhone' | 'reminderType'>) {
  return Boolean(details.patientPhone)
    && isEventEnabled(getSMSConfigFromSettings(settings), 'patient', smsReminderEvent(details.reminderType))
}

export async function sendPatientReminderSms(settings: Record<string, unknown> | null, details: ReminderDetails) {
  const config = getSMSConfigFromSettings(settings)
  return sendSMS({
    clinicId: details.clinicId,
    recipientPhone: formatPhoneNumber(String(details.patientPhone), config.default_country_code),
    recipientName: details.patientName,
    message: patientMessage(details),
    notificationType: smsReminderEvent(details.reminderType),
    treatmentId: details.treatmentId,
    patientId: details.patientId,
  })
}

/** To the phones of the team, when the clinic asked for it. A failure here does not change the reminder of the patient */
export async function sendStaffReminderSms(settings: Record<string, unknown> | null, details: ReminderDetails) {
  const config: SMSConfig = getSMSConfigFromSettings(settings)
  const event = smsReminderEvent(details.reminderType)
  if (!isEventEnabled(config, 'staff', event)) return

  for (const phone of [config.staff.phone, config.staff.extra_phone].filter(Boolean)) {
    try {
      const result = await sendSMS({
        clinicId: details.clinicId,
        recipientPhone: formatPhoneNumber(phone, config.default_country_code),
        recipientName: 'Staff',
        message: staffMessage(details),
        notificationType: `staff_${event}`,
        treatmentId: details.treatmentId,
      })
      if (!result.success) console.error('[cron/send-reminders] Staff SMS failed:', result.error)
    } catch (error) {
      console.error('[cron/send-reminders] Staff SMS error:', error)
    }
  }
}
