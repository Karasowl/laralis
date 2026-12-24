'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BookingReceipt } from './booking-receipt'

export interface SentBooking {
  id: string
  receipt: BookingReceipt
}

/**
 * The requests that were sent from this page. Everything a confirmation shows is already on the
 * phone, so it opens here without asking for another page: the connection may be lost right after
 * sending. It takes the place of the form in the history, so going back does not send it again.
 */
export function useSentBooking() {
  const [sent, setSent] = useState<SentBooking[]>([])
  // Each entry of the history names the one it shows
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => setOpenId(event.state?.sentBooking ?? null)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const open = useCallback((booking: SentBooking, address: string) => {
    window.history.replaceState({ sentBooking: booking.id }, '', address)
    setSent((before) => [...before, booking])
    setOpenId(booking.id)
  }, [])

  const startAnother = useCallback((address: string) => {
    window.history.pushState({}, '', address)
    setOpenId(null)
  }, [])

  return { shown: sent.find(({ id }) => id === openId), isAnother: sent.length > 0, open, startAnother }
}
