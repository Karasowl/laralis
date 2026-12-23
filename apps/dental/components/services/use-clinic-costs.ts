'use client'

import { useCallback, useEffect, useState } from 'react'
import { callApi } from './call-api'

export interface ClinicCosts {
  perMinuteCents: number
  /** What has to be filled in before a price can be worked out. Unknown when the role cannot see it. */
  missing: 'schedule' | 'fixed_costs' | 'unknown' | null
}

interface CostPerMinute {
  per_minute_cents: number
  monthly_fixed_cents: number
  effective_minutes_per_month: number
}

async function readClinicCosts(): Promise<ClinicCosts | null> {
  const costs = await callApi<CostPerMinute>('/api/time/cost-per-minute')
  if (costs.ok) {
    const { per_minute_cents, monthly_fixed_cents, effective_minutes_per_month } = costs.data
    const missing = effective_minutes_per_month > 0 ? (monthly_fixed_cents > 0 ? null : 'fixed_costs') : 'schedule'
    return { perMinuteCents: per_minute_cents, missing }
  }
  if (costs.status !== 403) return null

  // Some roles create services without seeing the costs of the clinic. Each service in the list
  // brings the cost of its minutes, so the price comes out the same for everybody.
  const services = await callApi<Array<{ est_minutes: number; fixed_cost_cents: number }>>('/api/services')
  if (!services.ok) return null
  const service = services.data.find(({ est_minutes }) => est_minutes > 0)
  const perMinuteCents = service ? service.fixed_cost_cents / service.est_minutes : 0
  return { perMinuteCents, missing: perMinuteCents > 0 ? null : 'unknown' }
}

/** Costs is undefined while it is being read and null when it could not be read. */
export function useClinicCosts() {
  const [costs, setCosts] = useState<ClinicCosts | null>()

  const reload = useCallback(async () => {
    setCosts(undefined)
    setCosts(await readClinicCosts())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { costs, reload }
}
