import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

/** What the person can see of the panel and of the break-even screen. */
export type PanelAccess = ReturnType<typeof panelAccess>

/** Each part follows the permission of the routes that fill it, so none is left with zeros or errors. */
export function panelAccess(can: (permission: Permission) => boolean) {
  const canSeeReports = can('financial_reports.view')
  const canSeeCosts = can('break_even.view') && can('fixed_costs.view') && can('assets.view')

  return {
    panel: canSeeReports,
    marketing: can('campaigns.view'),
    patients: can('patients.view'),
    treatments: can('treatments.view'),
    breakEven: canSeeCosts,
    breakEvenScreen: canSeeCosts && canSeeReports,
    settings: can('settings.view'),
    editGoal: can('settings.view') && can('settings.edit'),
  }
}

/**
 * Clinic of the screen and what the person can see. When one of them could not be
 * read it says `failed`, which is not the same as not having permission.
 */
export function usePanelAccess() {
  const { currentClinic, error: clinicError } = useWorkspace()
  const { can, loading, error: permissionsError } = usePermissions()
  const failed = Boolean(permissionsError) || (!currentClinic && Boolean(clinicError))

  return {
    clinic: currentClinic,
    failed,
    loading: !failed && (loading || !currentClinic),
    access: panelAccess(can),
  }
}
