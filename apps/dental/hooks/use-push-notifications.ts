import { useCallback, useEffect, useState } from 'react'

/** Why this device could not be subscribed. */
export type PushProblem = 'denied' | 'unavailable' | 'failed'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

const send = (url: string, body: object) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Alerts of the browser on this device, and the copy of the subscription that the server keeps. */
export function usePushNotifications() {
  const [isSupported, setIsSupported] = useState(false)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    setIsSupported(true)
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setIsSubscribed(Boolean(subscription)))
      .catch((error) => console.error('[usePushNotifications] Failed to check the subscription:', error))
  }, [])

  /** Returns why it could not be done, or null when it was. */
  const subscribe = useCallback(async (): Promise<PushProblem | null> => {
    if (!VAPID_PUBLIC_KEY) return 'unavailable'
    setIsLoading(true)
    try {
      if ((await Notification.requestPermission()) !== 'granted') return 'denied'
      if (!(await navigator.serviceWorker.getRegistration())) {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      }
      const registration = await navigator.serviceWorker.ready
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(VAPID_PUBLIC_KEY),
        }))

      const response = await send('/api/notifications/push/subscribe', {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime,
        keys: { p256dh: encodeKey(subscription.getKey('p256dh')), auth: encodeKey(subscription.getKey('auth')) },
      })
      if (!response.ok) throw new Error('The subscription was not saved')
      setIsSubscribed(true)
      return null
    } catch (error) {
      console.error('[usePushNotifications] Subscribe error:', error)
      return 'failed'
    } finally {
      setIsLoading(false)
    }
  }, [])

  /** Says whether this device stopped receiving alerts. */
  const unsubscribe = useCallback(async (): Promise<boolean> => {
    setIsLoading(true)
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await subscription.unsubscribe()
        await send('/api/notifications/push/unsubscribe', { endpoint: subscription.endpoint })
      }
      setIsSubscribed(false)
      return true
    } catch (error) {
      console.error('[usePushNotifications] Unsubscribe error:', error)
      return false
    } finally {
      setIsLoading(false)
    }
  }, [])

  return { isSupported, isSubscribed, isLoading, subscribe, unsubscribe }
}

function decodeKey(base64Url: string): Uint8Array {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(window.atob(base64), (character) => character.charCodeAt(0))
}

const encodeKey = (key: ArrayBuffer | null) =>
  key ? window.btoa(String.fromCharCode(...Array.from(new Uint8Array(key)))) : ''
