import type { EffectivePermissions } from '@/lib/permissions/effective'

/** Which workspace and which clinic are active, decided without React so it can be tested. */

export interface AppUser {
  id: string
  email?: string | null
  user_metadata?: Record<string, any>
}

export interface Workspace {
  id: string
  name: string
  slug: string
  description?: string
  logo_url?: string
  settings?: any
  status?: 'draft' | 'active' | 'archived' | 'expired' | 'pending_deletion' | 'deleted'
  setup_started_at?: string | null
  setup_last_seen_at?: string | null
  setup_completed_at?: string | null
  archived_at?: string | null
  pending_deletion_at?: string | null
  deleted_at?: string | null
  delete_after?: string | null
  onboarding_completed: boolean
  onboarding_step: number
}

export interface Clinic {
  id: string
  workspace_id: string
  name: string
  address?: string
  phone?: string
  email?: string
  is_active: boolean
  currency?: string
  locale?: string
  price_rounding?: number
}

/** The answer of /api/permissions/session. */
export interface WorkspaceSession {
  user: AppUser
  workspaces: Workspace[]
  clinics: Clinic[]
  /** What the person can do in the active clinic, or null when they cannot enter any. */
  access: EffectivePermissions | null
}

type Lifecycle = Pick<Workspace, 'status' | 'onboarding_completed'>

const HIDDEN_STATUSES = ['archived', 'pending_deletion', 'deleted']
const RESUMABLE_STATUSES = ['draft', 'expired']

const getWorkspaceStatus = (workspace: Lifecycle) =>
  workspace.status || (workspace.onboarding_completed ? 'active' : 'draft')

export const isActiveWorkspace = (workspace: Lifecycle) => getWorkspaceStatus(workspace) === 'active'

export const isResumableWorkspace = (workspace: Lifecycle) =>
  !workspace.onboarding_completed && RESUMABLE_STATUSES.includes(getWorkspaceStatus(workspace))

export const isHiddenWorkspace = (workspace: Lifecycle) => HIDDEN_STATUSES.includes(getWorkspaceStatus(workspace))

/**
 * Picks the first wanted workspace that can be used, and otherwise the first one that is active.
 * One that was never finished is only for the setup screens, unless there is no other.
 */
export function chooseWorkspace(
  workspaces: Workspace[],
  wantedIds: Array<string | null | undefined>,
  onSetupPath: boolean
): Workspace | null {
  const active = workspaces.filter(isActiveWorkspace)
  const canUse = (workspace: Workspace) => onSetupPath || active.length === 0 || isActiveWorkspace(workspace)
  for (const id of wantedIds) {
    const wanted = workspaces.find((workspace) => workspace.id === id)
    if (wanted && canUse(wanted)) return wanted
  }
  return active[0] ?? (onSetupPath ? workspaces.find(isResumableWorkspace) : undefined) ?? workspaces[0] ?? null
}

/** Picks the first wanted clinic of the workspace, and otherwise its first clinic. */
export function chooseClinic(clinics: Clinic[], wantedIds: Array<string | null | undefined>): Clinic | null {
  for (const id of wantedIds) {
    const wanted = clinics.find((clinic) => clinic.id === id)
    if (wanted) return wanted
  }
  return clinics[0] ?? null
}
