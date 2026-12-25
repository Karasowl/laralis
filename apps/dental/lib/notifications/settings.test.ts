import { describe, expect, it } from 'vitest'
import { mergeSettings, visibleSettings } from './settings'

const stored = {
  email_enabled: true,
  confirmation_enabled: true,
  push: { enabled: true },
  whatsapp: { enabled: true, provider: 'dialog360', dialog360_api_key: 'D360', dialog360_phone_number_id: '77', templates: { confirm: 'x' } },
  sms: { enabled: true, twilio_auth_token: 'TWILIO', staff: { enabled: true, phone: '+52' }, use_templates: true },
}

describe('notification settings', () => {
  it('never shows the keys, only which ones are stored', () => {
    const visible = visibleSettings(stored)
    expect(JSON.stringify(visible)).not.toMatch(/D360|TWILIO/)
    expect(visible.saved_secrets).toEqual(['whatsapp.dialog360_api_key', 'sms.twilio_auth_token'])
    expect(visible.whatsapp).toMatchObject({ enabled: true, provider: '360dialog', dialog360_api_key: '' })
  })

  it('shows off what the clinic never turned on', () => {
    expect(visibleSettings(null)).toMatchObject({ email_enabled: false, confirmation_enabled: true, reminder_enabled: true })
    expect(visibleSettings({ email_enabled: true })).toMatchObject({ email_enabled: true, reminder_enabled: false })
  })

  it('keeps what the screen does not know and the keys that were not written again', () => {
    const saved = mergeSettings(stored, {
      email_enabled: false,
      whatsapp: { enabled: false, dialog360_api_key: '' },
      sms: { twilio_auth_token: 'NEW', staff: { phone: '+53' } },
    })
    expect(saved).toEqual({
      ...stored,
      email_enabled: false,
      whatsapp: { ...stored.whatsapp, enabled: false },
      sms: { ...stored.sms, twilio_auth_token: 'NEW', staff: { enabled: true, phone: '+53' } },
    })
    expect(mergeSettings(null, { sms: { twilio_auth_token: '', enabled: true } })).toEqual({ sms: { enabled: true } })
  })
})
