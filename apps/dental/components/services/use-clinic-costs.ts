'use client'

import { useCallback, useEffect, useState } from 'react'
import { useWorkspace } from '@/contexts/workspace-context'
import { useTimeSettings } from '@/hooks/use-time-settings'
import { useClinicApi, type ApiResult } from './call-api'

interface ListedService {
  est_minutes: number
  fixed_cost_cents: number
}

export interface ClinicCosts {
  perMinuteCents: number
  /** What has to be filled in before a price can be worked out. Unknown when the role cannot see it. */
  missing: 'schedule' | 'fixed_costs' | 'unknown' | null
}

const withFixedCost = (services: ListedService[]) =>
  services.find(({ est_minutes, fixed_cost_cents }) => est_minutes > 0 && fixed_cost_cents > 0)

function whatIsMissing(time: ReturnType<typeof useTimeSettings>): ClinicCosts['missing'] {
  if (!time.settingsRead) return 'unknown'
  if (time.calculations.realMinutesMonth <= 0) return 'schedule'
  if (!time.costsAvailable) return 'unknown'
  return time.totalFixedCosts > 0 ? null : 'fixed_costs'
}

/**
 * Fixed cost of one minute of the clinic. The list of services brings it for every role, so the
 * wizard works with the same cost that the services screen shows. Only when no service has it the
 * schedule and the monthly costs are read, which also tells what is missing.
 *
 * Costs is undefined while it is being read and null when it could not be read.
 */
export function useClinicCosts() {
  const [services, setServices] = useState<ApiResult<ListedService[]>>()
  const callApi = useClinicApi()
  const time = useTimeSettings({ autoLoad: false, clinicId: useWorkspace().currentClinic?.id })
  const { refreshData } = time

  const reload = useCallback(async () => {
    setServices(undefined)
    const answer = await callApi<ListedService[]>('/api/services')
    if (answer.ok && !withFixedCost(answer.data)) await refreshData()
    setServices(answer)
  }, [callApi, refreshData])

  // useApi gives new functions whenever the texts change, and that would read everything again
  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  let costs: ClinicCosts | null | undefined
  const service = services?.ok ? withFixedCost(services.data) : undefined
  if (service) costs = { perMinuteCents: service.fixed_cost_cents / service.est_minutes, missing: null }
  else if (services?.ok && time.ready && !time.error) {
    costs = { perMinuteCents: time.calculations.fixedCostPerMinuteCents, missing: whatIsMissing(time) }
  } else if (services) costs = null

  return { costs, reload }
}
