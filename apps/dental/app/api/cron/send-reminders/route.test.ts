// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { sendReminderEmail, sendSMS, sendNotificationToClinic } = vi.hoisted(() => ({
  sendReminderEmail: vi.fn(),
  sendSMS: vi.fn(),
  sendNotificationToClinic: vi.fn(),
}))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/email/service', () => ({ sendReminderEmail }))
vi.mock('@/lib/sms/service', async (original) => ({ ...(await original<object>()), sendSMS }))
vi.mock('@/lib/notifications/qa', () => ({
  isQaNotificationMockRequest: () => false,
  getPushNotificationServiceForRequest: () => ({ sendNotificationToClinic }),
}))

import { stored } from '@/tests/helpers/convex-on-tables'
import { convexServer } from '@/tests/helpers/convex-on-tables'
import { GET } from './route'

const run = async () => (await GET(new NextRequest('http://localhost/api/cron/send-reminders', {
  headers: { authorization: 'Bearer secret' },
}))).json()
const reminder = () => stored.scheduled_reminders[0]
const smsOn = (extra = {}) => ({ sms: { enabled: true, patient: { reminder_24h: true }, ...extra } })

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secret')
  vi.useFakeTimers({ toFake: ['Date'] })
  // 10:05 of the 27th at the clinic
  vi.setSystemTime(new Date('2026-12-27T16:05:00Z'))
  for (const table of Object.keys(stored)) delete stored[table]
  Object.assign(stored, {
    clinics: [{ id: 'c', name: 'Clínica', notification_settings: { email_enabled: true, reminder_enabled: true } }],
    patients: [{ id: 'ana', clinic_id: 'c', first_name: 'Ana', last_name: 'Ruiz', email: 'ana@example.com', phone: '7221234567' }],
    services: [{ id: 's', clinic_id: 'c', name: 'Limpieza', est_minutes: 30 }],
    treatments: [{
      id: 't', clinic_id: 'c', patient_id: 'ana', service_id: 's', status: 'scheduled',
      treatment_date: '2026-12-28', treatment_time: '10:00',
    }],
    scheduled_reminders: [{
      id: 'r', clinic_id: 'c', treatment_id: 't', patient_id: 'ana', status: 'pending', reminder_type: '24h',
      scheduled_for: '2026-12-27T16:00:00.000Z',
    }],
  })
  sendReminderEmail.mockReset().mockResolvedValue({ success: true, messageId: 'm1' })
  sendSMS.mockReset().mockResolvedValue({ success: true })
  sendNotificationToClinic.mockReset().mockResolvedValue({ attempted: 1, sent: 1, failed: 0, skipped: 0 })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('a reminder whose time has come', () => {
  it('goes out once, however many times the task runs', async () => {
    expect(await run()).toMatchObject({ processed: 1, sent: 1, push: { sent: 1 } })
    expect(await run()).toMatchObject({ processed: 0, sent: 0 })

    expect(sendReminderEmail).toHaveBeenCalledTimes(1)
    expect(stored.email_notifications).toMatchObject([{ status: 'sent', provider_message_id: 'm1', notification_type: 'reminder' }])
    expect(reminder()).toMatchObject({ status: 'sent', email_notification_id: stored.email_notifications[0].id })
  })

  it('does not go out again when saving that it was sent fails', async () => {
    const patch = convexServer.patchConvexDocumentByLegacyId
    vi.spyOn(convexServer, 'patchConvexDocumentByLegacyId').mockImplementation(async (table, id, changes) => {
      if (changes.status === 'sent' || changes.status === 'failed') throw new Error('no answer')
      return patch(table, id, changes)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await run()
    await run()

    expect(sendReminderEmail).toHaveBeenCalledTimes(1)
  })

  it('does not go out when it can not be written down first', async () => {
    vi.spyOn(convexServer, 'patchConvexDocumentByLegacyId').mockRejectedValue(new Error('no answer'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await run()).toMatchObject({ sent: 0, failed: 1 })
    expect(sendReminderEmail).not.toHaveBeenCalled()
  })

  it('counts the hours that are left on the clock of the clinic', async () => {
    await run()
    expect(sendReminderEmail.mock.calls[0][1]).toBe(24)
  })

  it('still goes out in the hours before an appointment, when the server already thinks it is over', async () => {
    vi.setSystemTime(new Date('2026-12-28T15:00:00Z'))
    await run()
    expect(sendReminderEmail.mock.calls[0][1]).toBe(1)
  })

  it.each([
    ['it was cancelled', () => { stored.treatments[0].status = 'cancelled' }],
    ['it is over', () => { stored.treatments[0].treatment_date = '2026-12-26' }],
    ['it was deleted', () => { stored.treatments = [] }],
    ['the clinic turned the reminders off', () => { stored.clinics[0].notification_settings.reminder_enabled = false }],
    ['there is no way to reach the patient', () => { stored.patients[0].email = null }],
  ])('stays quiet when %s', async (_why, change) => {
    change()
    expect(await run()).toMatchObject({ processed: 1, sent: 0, skipped: 1 })
    expect(reminder().status).toBe('cancelled')
    expect([sendReminderEmail, sendSMS, sendNotificationToClinic].some((send) => send.mock.calls.length > 0)).toBe(false)
  })
})

describe('the SMS of a reminder', () => {
  it('goes to a patient without an e-mail, when the clinic turned it on', async () => {
    stored.patients[0].email = null
    Object.assign(stored.clinics[0].notification_settings, smsOn())

    expect(await run()).toMatchObject({ sent: 1 })
    expect(sendReminderEmail).not.toHaveBeenCalled()
    expect(sendSMS).toHaveBeenCalledTimes(1)
    expect(sendSMS.mock.calls[0][0]).toMatchObject({
      recipientPhone: '+527221234567',
      notificationType: 'reminder_24h',
      message: 'Hola Ana, te recordamos tu cita mañana en Clínica. Servicio: Limpieza. Fecha: lunes, 28 de diciembre a las 10:00 AM. ¡Te esperamos!',
    })
  })

  it('goes to the team too, only when the clinic asked for it', async () => {
    Object.assign(stored.clinics[0].notification_settings, smsOn({ staff: { enabled: true, phone: '7220000000', reminder_24h: true } }))
    await run()
    expect(sendSMS.mock.calls.map(([sms]) => sms.notificationType)).toEqual(['reminder_24h', 'staff_reminder_24h'])
  })

  it('is enough for the reminder to count as sent when the e-mail fails', async () => {
    Object.assign(stored.clinics[0].notification_settings, smsOn())
    sendReminderEmail.mockResolvedValue({ success: false, error: 'Request timeout' })

    expect(await run()).toMatchObject({ sent: 1, failed: 0 })
    expect(stored.notification_retry_queue).toMatchObject([{ channel: 'email', status: 'pending', retry_count: 0 }])
  })
})

it('says that it failed when no way worked, and leaves another try of the e-mail for later', async () => {
  sendReminderEmail.mockResolvedValue({ success: false, error: 'Request timeout' })

  expect(await run()).toMatchObject({ sent: 0, failed: 1 })
  expect(reminder()).toMatchObject({ status: 'failed', error_message: 'Request timeout' })
  expect(stored.notification_retry_queue).toHaveLength(1)
})
