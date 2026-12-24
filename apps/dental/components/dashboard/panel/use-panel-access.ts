import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

/** What the person can see of the panel and of the break-even screen. */
export type PanelAccess = ReturnType<typeof panelAccess>

const FINANCE: Permission[] = [
  'financial_reports.view',
  'expenses.view',
  'fixed_costs.view',
  'assets.view',
  'break_even.view',
]

export function panelAccess(can: (permission: Permission) => boolean) {
  return {
    panel: FINANCE.some(can),
    marketing: true,
    patients: true,
    treatments: true,
    breakEven: true,
    breakEvenScreen: can('break_even.view'),
    settings: true,
    editGoal: true,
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
