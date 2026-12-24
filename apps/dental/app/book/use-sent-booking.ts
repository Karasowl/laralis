'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BookingReceipt } from './booking-receipt'

export interface SentBooking {
  id: string
  receipt: BookingReceipt
}

/** How the entry of the confirmation is told from the ones of the steps */
const SENT = 'sent'

/**
 * The request that was just sent. Everything its confirmation shows is already on the phone, so
 * it opens here without asking for another page: the connection may be lost right after sending.
 * It takes the place of the form in the history, so going back does not send it again.
 */
export function useSentBooking() {
  const [sent, setSent] = useState<SentBooking | null>(null)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => setIsOpen(event.state?.bookingStep === SENT)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const open = useCallback((booking: SentBooking, address: string) => {
    window.history.replaceState({ bookingStep: SENT }, '', address)
    setSent(booking)
    setIsOpen(true)
  }, [])

  const startAnother = useCallback((address: string) => {
    window.history.pushState({}, '', address)
    setIsOpen(false)
  }, [])

  return { sent: isOpen ? sent : null, open, startAnother }
}
