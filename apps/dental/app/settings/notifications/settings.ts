import { DEFAULT_SMS_CONFIG, type SMSConfig } from '@/lib/sms/types'
import type { WhatsAppSettings } from './WhatsAppSettingsCard'

export interface NotificationSettings {
  email_enabled: boolean
  confirmation_enabled: boolean
  reminder_enabled: boolean
  reminder_hours_before: number
  sender_name: string | null
  reply_to_email: string | null
  whatsapp: WhatsAppSettings
  sms: SMSConfig
}

const DEFAULT_WHATSAPP: WhatsAppSettings = {
  enabled: false,
  provider: 'twilio',
  twilio_account_sid: '',
  twilio_auth_token: '',
  twilio_phone_number: '',
  dialog360_api_key: '',
  default_country_code: '52',
  send_confirmations: true,
  send_reminders: true,
  reminder_hours_before: 24,
}

/** The settings as the form needs them. A channel that was never set up starts with its defaults. */
export function toFormSettings({
  whatsapp,
  sms,
  ...email
}: Omit<NotificationSettings, 'whatsapp' | 'sms'> & {
  whatsapp?: Partial<WhatsAppSettings>
  sms?: Partial<SMSConfig>
}): NotificationSettings {
  return {
    ...email,
    whatsapp: { ...DEFAULT_WHATSAPP, ...whatsapp },
    sms: {
      ...DEFAULT_SMS_CONFIG,
      ...sms,
      patient: { ...DEFAULT_SMS_CONFIG.patient, ...sms?.patient },
      staff: { ...DEFAULT_SMS_CONFIG.staff, ...sms?.staff },
    },
  }
}
