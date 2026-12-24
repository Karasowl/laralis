'use client'

import { useEffect, useState } from 'react'
import { fetchTimes } from './booking-api'

interface Question {
  clinicId: string
  serviceId: string
  date: string | null
  /** The form that asks. The hour that it already sent is still offered to it */
  requestId?: string
}

/**
 * Free times of the chosen day. Every answer keeps the question it belongs to, so the
 * times of another day are never on the screen, not even while the new ones load.
 */
export function useAvailability({ clinicId, serviceId, date, requestId }: Question) {
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<{ question: string; times: string[] | null } | null>(null)
  const question = [clinicId, serviceId, date, attempt].join('|')

  useEffect(() => {
    if (!date) return
    const controller = new AbortController()
    fetchTimes({ clinicId, serviceId, date, requestId }, controller.signal).then((times) => {
      if (!controller.signal.aborted) setAnswer({ question, times })
    })
    return () => controller.abort()
  }, [clinicId, serviceId, date, requestId, question])

  const current = answer?.question === question ? answer : null
  return {
    loading: date !== null && current === null,
    /** Null when they could not be loaded */
    times: current ? current.times : [],
    reload: () => setAttempt((count) => count + 1),
  }
}
