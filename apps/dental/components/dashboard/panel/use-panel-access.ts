import { useEffect, useRef } from 'react'
import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

/** What the person can see of the panel and of the break-even screen. */
export type PanelAccess = ReturnType<typeof panelAccess>

/** The menu offers the panel to who has one of these, although none of them fills its first three tabs. */
const COST_PERMISSIONS: Permission[] = ['expenses.view', 'fixed_costs.view', 'assets.view', 'break_even.view']

/** Each part follows the permission of the routes that fill it, so none is left with zeros or errors. */
export function panelAccess(can: (permission: Permission) => boolean) {
  const canSeeReports = can('financial_reports.view')
  const canSeeCampaigns = can('campaigns.view')

  return {
    /** The panel opens when at least one of its tabs has something to show. */
    panel: canSeeReports || (canSeeCampaigns && COST_PERMISSIONS.some((permission) => can(permission))),
    /** Summary, profitability and patients, and the income of the break-even screen. */
    reports: canSeeReports,
    marketing: canSeeCampaigns,
    patients: can('patients.view'),
    treatments: can('treatments.view'),
    services: can('services.view'),
    supplies: can('supplies.view'),
    breakEven: can('break_even.view') && can('fixed_costs.view') && can('assets.view'),
    settings: can('settings.view'),
    editGoal: can('settings.view') && can('settings.edit'),
  }
}

/**
 * Clinic of the screen and what the person can see. When one of them could not be
 * read it says `failed`, which is not the same as not having permission.
 */
export function usePanelAccess() {
  const { user, currentClinic, loading: loadingSession, error: clinicError } = useWorkspace()
  const { can, loading, error: permissionsError } = usePermissions()

  // The workspace says nothing when it could not read who is signed in, it only ends
  // without a person. Signing out leaves it the same way, but then there was a clinic.
  const hadClinic = useRef(false)
  useEffect(() => { if (currentClinic) hadClinic.current = true }, [currentClinic])
  const lostSession = !loadingSession && !user && !hadClinic.current
  const failed = Boolean(permissionsError) || (!currentClinic && (Boolean(clinicError) || lostSession))

  return {
    clinic: currentClinic,
    failed,
    loading: !failed && (loading || !currentClinic),
    access: panelAccess(can),
  }
}
