// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)

import { updateEmailDeliveryStatus } from '@/lib/email/webhooks'
import { updateWhatsAppDeliveryStatus } from '@/lib/whatsapp/delivery-status'
import { getTemplate } from '@/lib/whatsapp/templates'
import { stored } from '@/tests/helpers/convex-on-tables'

const AT = '2026-12-27T16:00:00.000Z'

beforeEach(() => {
  for (const table of Object.keys(stored)) delete stored[table]
})

describe('what the providers tell afterwards', () => {
  it('marks the e-mail that bounced, and no other', async () => {
    stored.email_notifications = [
      { id: 'a', provider_message_id: 'm1', status: 'sent', metadata: { source: 'cron' } },
      { id: 'b', provider_message_id: 'm2', status: 'sent' },
    ]
    const result = await updateEmailDeliveryStatus({
      providerMessageId: 'm1', eventType: 'email.bounced', status: 'bounced', eventAt: AT,
      errorMessage: 'Mailbox unavailable', metadata: { provider_status: 'bounced' },
    })
    expect(result).toEqual({ updatedCount: 1 })
    expect(stored.email_notifications).toMatchObject([
      { status: 'bounced', error_message: 'Mailbox unavailable', metadata: { source: 'cron', provider_status: 'bounced' } },
      { status: 'sent' },
    ])
  })

  it('writes down that a WhatsApp message was delivered, in the notification and in the inbox', async () => {
    stored.whatsapp_notifications = [{ id: 'a', provider_message_id: 'w1', status: 'sent' }]
    stored.inbox_messages = [{ id: 'b', channel_message_id: 'w1', metadata: { provider_status: 'sent' } }]

    expect(await updateWhatsAppDeliveryStatus({ providerMessageId: 'w1', status: 'delivered', timestamp: AT, provider: 'twilio' }))
      .toEqual({ notificationCount: 1, inboxMessageCount: 1 })
    expect(stored.whatsapp_notifications[0]).toMatchObject({ status: 'delivered', delivered_at: AT })
    expect(stored.inbox_messages[0].metadata).toEqual({
      provider: 'twilio', provider_status: 'delivered', provider_status_at: AT, provider_delivered_at: AT,
    })
  })
})

describe('the text of a WhatsApp message', () => {
  it('is the one of the clinic, and the one of the app when it wrote none', async () => {
    expect((await getTemplate('c', 'booking_received'))?.content).toContain('recibimos tu solicitud')
    stored.whatsapp_templates = [
      { id: 'other', clinic_id: 'other', template_type: 'booking_received', language: 'es', content: 'De otra clínica' },
      { id: 'own', clinic_id: 'c', template_type: 'booking_received', language: 'es', content: 'Recibido' },
    ]
    expect(await getTemplate('c', 'booking_received')).toEqual({ id: 'own', content: 'Recibido' })
  })
})
