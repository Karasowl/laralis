'use client'

import { useEffect, useState } from 'react'
import { fetchClinic, type ClinicProblem } from './booking-api'
import type { PublicClinic } from './types'

/** Neither a clinic nor a problem means that it is still loading. Without a name nothing is asked */
export function usePublicClinic(slug: string | null) {
  const [clinic, setClinic] = useState<PublicClinic | null>(null)
  const [problem, setProblem] = useState<ClinicProblem | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!slug) return
    const controller = new AbortController()
    fetchClinic(slug, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      if ('clinic' in result) setClinic(result.clinic)
      else setProblem(result.problem)
    })
    return () => controller.abort()
  }, [slug, attempt])

  const reload = () => {
    setProblem(null)
    setAttempt((current) => current + 1)
  }

  return { clinic, problem, reload }
}
