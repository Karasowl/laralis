import crypto from 'node:crypto'
import webpush from 'web-push'
import { describe, expect, it, vi } from 'vitest'
import { PushNotificationService, type PushNotificationStore, type PushSubscriptionRow, type WebPushAdapter } from './service'

// Our types of the library only have what the app uses.
const library = webpush as unknown as {
  generateRequestDetails(...request: unknown[]): { headers: { Topic?: string } }
}

const phone = crypto.createECDH('prime256v1')
phone.generateKeys()
const subscription: PushSubscriptionRow = {
  id: 'subscription',
  clinic_id: 'clinic',
  user_id: 'user',
  endpoint: 'https://push.example.test/phone',
  keys_p256dh: phone.getPublicKey('base64url'),
  keys_auth: crypto.randomBytes(16).toString('base64url'),
}

const store: PushNotificationStore = {
  listActiveSubscriptionsForUser: async () => [subscription],
  listActiveSubscriptionsForClinic: async () => [subscription],
  createNotificationLog: async () => 'log',
  markNotificationSent: vi.fn(),
  markNotificationFailed: vi.fn(),
  deactivateSubscription: vi.fn(),
}

describe('alerts to the phone', () => {
  it('can be sent whatever they are about', async () => {
    const topics: unknown[] = []
    // Prepares the request with the real library, which refuses what a push server would, and does not send it.
    const adapter: WebPushAdapter = {
      setVapidDetails: () => undefined,
      sendNotification: async (target, payload, options) => {
        topics.push(library.generateRequestDetails(target, payload, options).headers.Topic)
      },
    }
    const service = new PushNotificationService(adapter, store, { requireVapidConfig: false })
    const send = (tag?: string) =>
      service.sendNotificationToClinic({ clinicId: 'clinic', notificationType: 'test', payload: { title: 'a', body: 'b', tag } })

    const booking = `public-booking-${crypto.randomUUID()}`
    for (const tag of [booking, booking, `low-stock-${crypto.randomUUID()}`, 'cita número 1', undefined]) {
      expect((await send(tag)).results[0]).toMatchObject({ status: 'sent' })
    }
    // The same alert twice replaces the one that is waiting. Another one does not.
    expect(topics[0]).toBe(topics[1])
    expect(topics[0]).not.toBe(topics[2])
    expect(topics[4]).toBeUndefined()
  })
})
