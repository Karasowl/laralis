import { listNotificationRows } from '@/lib/notifications/rows'
import type { NotificationType, WhatsAppQuickReplyButton, WhatsAppTemplate } from './types'

const DEFAULT_TEMPLATES: Array<Pick<WhatsAppTemplate, 'name' | 'template_type' | 'content' | 'language'>> = [
  {
    name: 'Confirmacion de Cita',
    template_type: 'appointment_confirmation',
    content:
      'Hola {{patient_name}}, tu cita en {{clinic_name}} ha sido confirmada para el {{date}} a las {{time}}. Servicio: {{service_name}}. Te esperamos!',
    language: 'es',
  },
  {
    name: 'Recordatorio de Cita',
    template_type: 'appointment_reminder',
    content:
      'Hola {{patient_name}}, te recordamos que tienes una cita {{time_until}} en {{clinic_name}}. Fecha: {{date}} a las {{time}}.',
    language: 'es',
  },
  {
    name: 'Cita Cancelada',
    template_type: 'appointment_cancelled',
    content:
      'Hola {{patient_name}}, tu cita del {{date}} a las {{time}} en {{clinic_name}} fue cancelada. Contactanos para reagendar.',
    language: 'es',
  },
  {
    name: 'Solicitud Recibida',
    template_type: 'booking_received',
    content:
      'Hola {{patient_name}}, recibimos tu solicitud de cita en {{clinic_name}} para el {{date}} a las {{time}}. Te confirmaremos pronto.',
    language: 'es',
  },
  {
    name: 'Reserva Confirmada',
    template_type: 'booking_confirmed',
    content:
      'Hola {{patient_name}}, tu solicitud de cita en {{clinic_name}} fue confirmada. Te esperamos el {{date}} a las {{time}}.',
    language: 'es',
  },
  {
    name: 'Appointment Confirmation',
    template_type: 'appointment_confirmation',
    content:
      'Hi {{patient_name}}, your appointment at {{clinic_name}} has been confirmed for {{date}} at {{time}}. Service: {{service_name}}. See you there!',
    language: 'en',
  },
  {
    name: 'Appointment Reminder',
    template_type: 'appointment_reminder',
    content:
      'Hi {{patient_name}}, this is a reminder that you have an appointment {{time_until}} at {{clinic_name}}. Date: {{date}} at {{time}}.',
    language: 'en',
  },
  {
    name: 'Appointment Cancelled',
    template_type: 'appointment_cancelled',
    content:
      'Hi {{patient_name}}, we regret to inform you that your appointment on {{date}} at {{time}} at {{clinic_name}} has been cancelled. Contact us to reschedule.',
    language: 'en',
  },
  {
    name: 'Booking Received',
    template_type: 'booking_received',
    content:
      'Hi {{patient_name}}, we have received your appointment request at {{clinic_name}} for {{date}} at {{time}}. We will confirm shortly.',
    language: 'en',
  },
  {
    name: 'Booking Confirmed',
    template_type: 'booking_confirmed',
    content:
      'Hi {{patient_name}}, your appointment request at {{clinic_name}} has been confirmed! See you on {{date}} at {{time}}.',
    language: 'en',
  },
]

const DEFAULT_TEMPLATE_QUICK_REPLIES: Partial<Record<NotificationType, WhatsAppQuickReplyButton[]>> = {
  appointment_confirmation: [
    { id: 'appointment_confirmation:confirm', title: 'Confirmar' },
    { id: 'appointment_confirmation:reschedule', title: 'Reagendar' },
    { id: 'appointment_confirmation:cancel', title: 'Cancelar' },
  ],
  appointment_reminder: [
    { id: 'appointment_reminder:confirm', title: 'Confirmar' },
    { id: 'appointment_reminder:reschedule', title: 'Reagendar' },
    { id: 'appointment_reminder:cancel', title: 'Cancelar' },
  ],
  appointment_rescheduled: [
    { id: 'appointment_rescheduled:confirm', title: 'Confirmar' },
    { id: 'appointment_rescheduled:reschedule', title: 'Reagendar' },
    { id: 'appointment_rescheduled:cancel', title: 'Cancelar' },
  ],
  booking_received: [
    { id: 'booking_received:confirm_data', title: 'Confirmar datos' },
    { id: 'booking_received:change_time', title: 'Cambiar horario' },
    { id: 'booking_received:agent', title: 'Hablar con asesor' },
  ],
  booking_confirmed: [
    { id: 'booking_confirmed:confirm', title: 'Confirmar' },
    { id: 'booking_confirmed:reschedule', title: 'Reagendar' },
    { id: 'booking_confirmed:cancel', title: 'Cancelar' },
  ],
}

export function getQuickReplyButtonsForTemplate(
  templateType: NotificationType
): WhatsAppQuickReplyButton[] {
  return [...(DEFAULT_TEMPLATE_QUICK_REPLIES[templateType] || [])]
}

const FALLBACK_LANGUAGE = 'es'

/** The text that the clinic wrote for this message or, when it wrote none, the one that comes with the app */
export async function getTemplate(
  clinicId: string,
  templateType: NotificationType,
  language: string = FALLBACK_LANGUAGE
): Promise<Pick<WhatsAppTemplate, 'content'> & { id: string | null } | null> {
  const own = (await listNotificationRows('whatsapp_templates')).filter((row) =>
    row.clinic_id === clinicId && row.template_type === templateType && row.is_active !== false)

  for (const wanted of [language, FALLBACK_LANGUAGE]) {
    const written = own.find((row) => row.language === wanted)
    if (written) return { id: written.id, content: String(written.content) }
    const included = DEFAULT_TEMPLATES.find((row) => row.template_type === templateType && row.language === wanted)
    if (included) return { id: null, content: included.content }
  }
  console.error('[whatsapp] Template not found:', templateType)
  return null
}

/**
 * Replace template variables with actual values
 */
export function interpolateTemplate(
  content: string,
  variables: Record<string, string>
): string {
  let result = content
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`
    result = result.replace(new RegExp(placeholder, 'g'), value)
  }
  return result
}
