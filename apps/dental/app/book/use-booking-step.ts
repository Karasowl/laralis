'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export const BOOKING_STEPS = ['service', 'datetime', 'info'] as const

export type BookingStep = (typeof BOOKING_STEPS)[number]

/**
 * Step on the screen. Each one is an entry of the browser history, so the back button of
 * the phone goes to the previous step instead of leaving with everything that was written.
 * `furthest` is the last step that already has what it needs.
 */
export function useBookingStep(furthest: BookingStep) {
  const [wanted, setWanted] = useState<BookingStep>('service')
  const goingBack = useRef(false)

  useEffect(() => {
    // After a reload the entry still names the step it was on, and nothing is chosen anymore
    window.history.replaceState({ ...window.history.state, bookingStep: 'service' }, '')
    // Every step starts at the top, not where its entry was left
    window.history.scrollRestoration = 'manual'

    const onPopState = (event: PopStateEvent) => {
      goingBack.current = false
      setWanted(event.state?.bookingStep ?? 'service')
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.history.scrollRestoration = 'auto'
    }
  }, [])

  const goTo = useCallback((step: BookingStep) => {
    if (window.history.state?.bookingStep !== step) window.history.pushState({ bookingStep: step }, '')
    setWanted(step)
  }, [])

  /**
   * To the step before this one, and once: a second touch could leave the page. The browser
   * may be further, on a step that is missing something, or already there.
   */
  const goBackFrom = useCallback((step: BookingStep) => {
    const entry = BOOKING_STEPS.indexOf(window.history.state?.bookingStep ?? step)
    const distance = entry - BOOKING_STEPS.indexOf(step) + 1
    if (goingBack.current || distance < 1) return
    goingBack.current = true
    window.history.go(-distance)
  }, [])

  const index = Math.min(BOOKING_STEPS.indexOf(wanted), BOOKING_STEPS.indexOf(furthest))
  return { step: BOOKING_STEPS[index], goTo, goBackFrom }
}
