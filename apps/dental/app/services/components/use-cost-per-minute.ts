'use client'

import type { Service } from '@/hooks/use-services'
import { useTimeSettings } from '@/hooks/use-time-settings'

interface CostPerMinuteOptions {
  services: Service[]
  loading: boolean
  clinicId?: string
  /** False when the person cannot open the form that needs it */
  enabled: boolean
}

/**
 * Fixed cost per minute of the clinic in cents. The list already brings it inside each service, so
 * only an empty list has to ask for the working time and the fixed costs.
 * Undefined while it is being read. Null when it cannot be known, for example without permission.
 */
export function useCostPerMinute({ services, loading, clinicId, enabled }: CostPerMinuteOptions): number | null | undefined {
  const listed = services.find((service) => service.est_minutes > 0)
  const alone = enabled && !loading && !listed
  // Coming back from another tab where the costs were added. An open form only works out its figures again.
  const time = useTimeSettings({ clinicId, autoLoad: alone, refreshOnReturn: alone })

  if (listed) return listed.fixed_cost_cents / listed.est_minutes
  if (!time.ready) return undefined
  return time.costsAvailable && time.settingsRead ? time.calculations.fixedCostPerMinuteCents : null
}
