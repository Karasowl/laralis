// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { sendReminderEmail, sendSMSDeliveryAttempt } = vi.hoisted(() => ({ sendReminderEmail: vi.fn(), sendSMSDeliveryAttempt: vi.fn() }))
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/email/service', () => ({ sendReminderEmail }))
vi.mock('@/lib/sms', () => ({ sendSMSDeliveryAttempt }))

import { buildEmailRetryMetadata, queueNotificationRetry } from '@/lib/notifications/retry-queue'
import { stored } from '@/tests/helpers/convex-on-tables'
import { GET } from './route'

const run = async () => (await GET(new NextRequest('http://localhost/api/cron/retry-notifications', {
  headers: { authorization: 'Bearer secret' },
}))).json()
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000)
const metadata = buildEmailRetryMetadata({ kind: 'reminder', emailData: {} as never, hoursUntil: 24 })

beforeEach(async () => {
  vi.stubEnv('CRON_SECRET', 'secret')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-27T16:00:00Z'))
  for (const table of Object.keys(stored)) delete stored[table]
  stored.email_notifications = [{ id: 'e', clinic_id: 'c', status: 'failed', metadata }]
  stored.sms_notifications = [{ id: 's', clinic_id: 'c', status: 'failed', recipient_phone: '+527221234567', message_content: 'Hola' }]
  sendReminderEmail.mockReset().mockResolvedValue({ success: true, messageId: 'm1' })
  sendSMSDeliveryAttempt.mockReset().mockResolvedValue({ success: true, messageId: 'SM1' })
  await queueNotificationRetry({ clinicId: 'c', channel: 'email', notificationId: 'e', errorMessage: 'Request timeout', metadata })
  await queueNotificationRetry({ clinicId: 'c', channel: 'sms', notificationId: 's', errorMessage: 'Error 503' })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

it('tries again when its time comes, and only once', async () => {
  expect(await run()).toMatchObject({ processed: 0 })
  later(5)
  expect(await run()).toMatchObject({ processed: 2, succeeded: 2 })
  later(60)
  expect(await run()).toMatchObject({ processed: 0 })

  expect(sendReminderEmail).toHaveBeenCalledTimes(1)
  expect(stored.email_notifications).toMatchObject([{ status: 'sent', provider_message_id: 'm1', error_message: null }])
  expect(stored.sms_notifications).toMatchObject([{ status: 'sent', provider_message_id: 'SM1' }])
})

it('waits longer each time and gives up after three tries', async () => {
  sendReminderEmail.mockResolvedValue({ success: false, error: 'Request timeout' })
  sendSMSDeliveryAttempt.mockResolvedValue({ success: false, error: 'Invalid phone number' })

  later(5)
  expect(await run()).toMatchObject({ processed: 2, rescheduled: 1, abandoned: 1 })
  later(15)
  expect(await run()).toMatchObject({ processed: 1, rescheduled: 1 })
  later(60)
  expect(await run()).toMatchObject({ processed: 1, abandoned: 1 })
  expect(stored.notification_retry_queue.map(({ status }) => status)).toEqual(['abandoned', 'abandoned'])
})

it('keeps one place in the queue for each message', async () => {
  await queueNotificationRetry({ clinicId: 'c', channel: 'email', notificationId: 'e', errorMessage: 'Error 503' })
  expect(stored.notification_retry_queue).toHaveLength(2)
  expect(await queueNotificationRetry({ clinicId: 'c', channel: 'email', notificationId: 'x', errorMessage: 'Unauthorized' })).toBeNull()
})
