import { findByProviderMessage, patchNotificationRow } from '@/lib/notifications/rows'
import type { MessageStatus } from './types'

/** The date that goes with each state that a provider reports */
const DATE_OF: Partial<Record<MessageStatus, string>> = {
  sent: 'sent_at',
  delivered: 'delivered_at',
  read: 'read_at',
}

/**
 * Update notification and inbox delivery status from provider webhooks.
 *
 * Template/booking notifications are tracked in whatsapp_notifications.
 * Human or bot inbox replies are tracked in inbox_messages, so callbacks must
 * reconcile both tables by the provider message id.
 */
export async function updateWhatsAppDeliveryStatus(params: {
  providerMessageId: string
  status: MessageStatus
  timestamp?: string
  errorMessage?: string
  provider?: string
}): Promise<{
  notificationCount: number
  inboxMessageCount: number
}> {
  const { providerMessageId, status, timestamp, errorMessage, provider } = params
  const statusAt = timestamp || new Date().toISOString()
  const dateField = DATE_OF[status]

  const [notifications, inboxMessages] = await Promise.all([
    findByProviderMessage('whatsapp_notifications', 'provider_message_id', providerMessageId),
    findByProviderMessage('inbox_messages', 'channel_message_id', providerMessageId),
  ])
  for (const row of notifications) {
    await patchNotificationRow('whatsapp_notifications', row.id, {
      status,
      provider_status: status,
      ...(dateField && { [dateField]: statusAt }),
      ...(errorMessage && { error_message: errorMessage }),
    })
  }
  for (const row of inboxMessages) {
    await patchNotificationRow('inbox_messages', row.id, {
      metadata: {
        ...(row.metadata || {}),
        provider_status: status,
        provider_status_at: statusAt,
        ...(provider && { provider }),
        ...(errorMessage && { provider_error: errorMessage }),
        ...(dateField && { [`provider_${dateField}`]: statusAt }),
      },
    })
  }

  return { notificationCount: notifications.length, inboxMessageCount: inboxMessages.length }
}
