import { useEffect, useRef, useState } from 'react'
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
    expenses: can('expenses.view'),
    breakEven: can('break_even.view') && can('fixed_costs.view') && can('assets.view'),
    settings: can('settings.view'),
    editGoal: can('settings.view') && can('settings.edit'),
  }
}

/** A little longer than the clinics take, so a normal visit does not ask for them twice. */
export const CLINICS_WAIT_MS = 2000

/**
 * The workspace says it has loaded before its clinics arrive, and it never says that there are
 * none. When it stays without one this looks again, which also finds the one created meanwhile.
 */
function useHasNoClinics(): boolean {
  const { workspace, currentClinic, loading, error, refreshClinics } = useWorkspace()
  const workspaceId = workspace?.id
  const isWaiting = Boolean(workspaceId) && !currentClinic && !loading && !error
  const [checkedId, setCheckedId] = useState<string>()

  useEffect(() => {
    if (!isWaiting) return
    let isCurrent = true
    const timer = setTimeout(async () => {
      await refreshClinics()
      if (isCurrent) setCheckedId(workspaceId)
    }, CLINICS_WAIT_MS)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [isWaiting, workspaceId, refreshClinics])

  return isWaiting && checkedId === workspaceId
}

/**
 * Clinic of the screen and what the person can see. When one of them could not be
 * read it says `failed`, which is not the same as not having permission.
 */
export function usePanelAccess() {
  const { user, currentClinic, loading: loadingSession, error: clinicError } = useWorkspace()
  const { can, loading, error: permissionsError } = usePermissions()
  const noClinics = useHasNoClinics()

  // The workspace says nothing when it could not read who is signed in, it only ends
  // without a person. Signing out leaves it the same way, but then there was a clinic.
  const hadClinic = useRef(false)
  useEffect(() => { if (currentClinic) hadClinic.current = true }, [currentClinic])
  const lostSession = !loadingSession && !user && !hadClinic.current
  // The permissions belong to a clinic. Without one the server denies them, and that is not a failure
  const failed = Boolean(currentClinic ? permissionsError : clinicError || lostSession)

  return {
    clinic: currentClinic,
    failed,
    /** There is nothing to load until somebody creates a clinic in this workspace. */
    noClinics,
    loading: !failed && !noClinics && (loading || !currentClinic),
    access: panelAccess(can),
  }
}
