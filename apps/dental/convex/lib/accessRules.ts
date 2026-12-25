import { encodeConvexFieldName } from '../../lib/convex/legacy'

/**
 * Who may enter which clinic and what they may do there, decided from the rows of one user.
 *
 * Pure on purpose. convex/lib/access.ts loads the rows in a single query and the Next.js server
 * applies these rules, so one round trip settles identity, clinic and every permission of a request.
 */
export type AccessRow = Record<string, any>

/** The grants of one role in one scope, as "resource.action" keys. */
export interface RoleGrants {
  role: string
  scope: string
  allowed: string[]
  denied: string[]
}

export interface AccessSnapshot {
  userId: string
  email: string | null
  userMetadata: Record<string, unknown>
  /** Workspaces they own or appear in as a member, active or not, oldest first. */
  workspaces: AccessRow[]
  /** Every membership row of the user, inactive ones included, oldest first. */
  workspaceUsers: AccessRow[]
  workspaceMembers: AccessRow[]
  clinicUsers: AccessRow[]
  /** Clinics of all those workspaces and memberships, oldest first. */
  clinics: AccessRow[]
  roleGrants: RoleGrants[]
  customRoles: AccessRow[]
}

const HIDDEN_WORKSPACE_STATUSES = new Set(['archived', 'pending_deletion', 'deleted'])

export const rowId = (row: AccessRow) => String(row.id ?? row.legacyId)
const isLive = (row: AccessRow) => row.is_active !== false
const workspaceStatus = (row: AccessRow) => row.status || (row.onboarding_completed ? 'active' : 'draft')
const createdAt = (row: AccessRow) => Date.parse(row.created_at ?? '') || 0

function ownsWorkspace(access: AccessSnapshot, workspaceId: string) {
  return access.workspaces.some((row) => rowId(row) === workspaceId && row.owner_id === access.userId)
}

export function findClinic(access: AccessSnapshot, clinicId: string): AccessRow | null {
  return access.clinics.find((clinic) => clinic.id === clinicId || clinic.legacyId === clinicId) ?? null
}

/** An empty or missing list means every clinic of the workspace. */
function allowsClinic(membership: AccessRow, clinicId: string) {
  const allowed = Array.isArray(membership.allowed_clinics) ? membership.allowed_clinics.map(String) : []
  return allowed.length === 0 || allowed.includes(clinicId)
}

/**
 * Memberships that still count in a workspace. workspace_users is the current table and
 * workspace_members the one it replaced, so the old row only speaks when there is no new one:
 * otherwise a person removed from the team would keep their access through it.
 */
function liveMemberships(access: AccessSnapshot, workspaceId: string) {
  const inWorkspace = (row: AccessRow) => String(row.workspace_id) === workspaceId
  const current = access.workspaceUsers.filter(inWorkspace)
  return (current.length > 0 ? current : access.workspaceMembers.filter(inWorkspace)).filter(isLive)
}

/** Workspaces the user can open: their own plus the ones where they are still a member, newest first. */
export function accessibleWorkspaces(access: AccessSnapshot): AccessRow[] {
  return access.workspaces
    .filter((row) => ownsWorkspace(access, rowId(row)) || liveMemberships(access, rowId(row)).length > 0)
    .sort((left, right) => createdAt(right) - createdAt(left))
}

/** Workspaces where the user is still a member, whether or not they own them. */
export function membershipWorkspaceIds(access: AccessSnapshot): string[] {
  return access.workspaces.map(rowId).filter((id) => liveMemberships(access, id).length > 0)
}

/** Whether a request may work on this clinic at all. Each action still needs its permission. */
export function canEnterClinic(access: AccessSnapshot, clinicId: string): boolean {
  const clinic = findClinic(access, clinicId)
  if (!clinic) return false
  const id = rowId(clinic)
  if (access.clinicUsers.some((row) => String(row.clinic_id) === id && isLive(row))) return true

  const workspaceId = clinic.workspace_id != null ? String(clinic.workspace_id) : null
  if (!workspaceId) return false
  if (ownsWorkspace(access, workspaceId)) return true
  return liveMemberships(access, workspaceId).some((membership) => allowsClinic(membership, id))
}

/** Clinic for a user who has not chosen one: the first by name of their newest workspace in use. */
export function defaultClinicId(access: AccessSnapshot): string | null {
  const reachable = access.clinics
    .filter((clinic) => canEnterClinic(access, rowId(clinic)))
    .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? '')))
  const live = reachable.filter(isLive)
  const isHidden = (row: AccessRow) => HIDDEN_WORKSPACE_STATUSES.has(workspaceStatus(row))
  const visible = accessibleWorkspaces(access).filter((row) => !isHidden(row))
  const finished = visible.filter((row) => workspaceStatus(row) === 'active')

  for (const workspace of [...finished, ...visible]) {
    const clinic = live.find((row) => String(row.workspace_id) === rowId(workspace))
    if (clinic) return rowId(clinic)
  }
  // Somebody who was only added to a clinic, or whose workspaces are all closed.
  const hidden = new Set(access.workspaces.filter(isHidden).map(rowId))
  const chosen = live.find((clinic) => !hidden.has(String(clinic.workspace_id))) ?? reachable[0]
  return chosen ? rowId(chosen) : null
}

/** Same answer as the SQL function is_clinic_member (migration 72), with strict is_active. */
export function isClinicMember(access: AccessSnapshot, clinicId: string): boolean {
  const clinic = findClinic(access, clinicId)
  if (!clinic) return false
  const id = rowId(clinic)
  if (access.clinicUsers.some((row) => String(row.clinic_id) === id && row.is_active === true)) return true

  const workspaceId = clinic.workspace_id != null ? String(clinic.workspace_id) : null
  return Boolean(workspaceId) && access.workspaceUsers.some(
    (row) => String(row.workspace_id) === workspaceId && row.is_active === true && allowsClinic(row, id)
  )
}

/**
 * Same answer as the SQL function check_user_permission (migration 76):
 *   1. no active workspace_users row -> false
 *   2. owner -> true. super_admin -> true, except deleting or transferring the workspace
 *   3. clinic outside a non-empty allowed_clinics -> false
 *   4. workspace custom_permissions -> that value
 *   5. clinic custom_permissions -> that value
 *   6. clinic role or template, then workspace role or template, else false
 */
export function hasPermission(access: AccessSnapshot, clinicId: string, permission: string): boolean {
  const [resource, action] = permission.split('.')
  if (!resource || !action) return false
  const key = `${resource}.${action}`

  const clinic = findClinic(access, clinicId)
  if (!clinic?.workspace_id) return false
  const id = rowId(clinic)
  const workspaceId = String(clinic.workspace_id)

  const member = access.workspaceUsers.find(
    (row) => String(row.workspace_id) === workspaceId && row.is_active === true
  )
  if (!member) return false
  if (member.role === 'owner') return true
  if (member.role === 'super_admin') return key !== 'workspace.delete' && key !== 'workspace.transfer_ownership'
  if (!allowsClinic(member, id)) return false

  const memberOverride = readFlag(member.custom_permissions, key)
  if (memberOverride !== null) return memberOverride

  const clinicMember = access.clinicUsers.find((row) => String(row.clinic_id) === id && row.is_active === true)
  const clinicOverride = readFlag(clinicMember?.custom_permissions, key)
  if (clinicOverride !== null) return clinicOverride

  return (
    (clinicMember ? roleDecision(access, clinicMember, 'clinic', key) : null) ??
    roleDecision(access, member, 'workspace', key) ??
    false
  )
}

/** What a role says about a permission, or null when it says nothing. */
function roleDecision(access: AccessSnapshot, member: AccessRow, scope: string, key: string): boolean | null {
  if (!member.custom_role_id) return granted(access, member.role, scope, key)

  const template = access.customRoles.find(
    (row) =>
      (row.id === member.custom_role_id || row.legacyId === member.custom_role_id) &&
      row.scope === scope &&
      row.is_active === true
  )
  if (!template) return null
  return readFlag(template.permissions, key) ?? granted(access, template.base_role, scope, key)
}

function granted(access: AccessSnapshot, role: string | null | undefined, scope: string, key: string) {
  if (!role) return null
  const grants = access.roleGrants.find((row) => row.role === role && row.scope === scope)
  if (grants?.allowed.includes(key)) return true
  if (grants?.denied.includes(key)) return false
  return null
}

/** Reads a permission map. Convex stores its keys encoded ("patients.view" -> "patients_u2e_view"). */
function readFlag(map: AccessRow | null | undefined, key: string): boolean | null {
  if (!map || typeof map !== 'object') return null
  const value = map[encodeConvexFieldName(key)]
  if (value === undefined || value === null) return null
  if (typeof value === 'string') return value === 'true' || value === 't'
  return Boolean(value)
}

/** Groups role_permissions rows. The first row of a permission wins, as in the SQL lookup. */
export function groupRoleGrants(rows: AccessRow[]): RoleGrants[] {
  const groups = new Map<string, RoleGrants>()
  for (const row of rows) {
    const id = `${row.scope}:${row.role}`
    const group: RoleGrants = groups.get(id) ?? { role: row.role, scope: row.scope, allowed: [], denied: [] }
    groups.set(id, group)
    const key = `${row.resource}.${row.action}`
    if (group.allowed.includes(key) || group.denied.includes(key)) continue
    const isAllowed = row.allowed === true || row.allowed === 'true'
    ;(isAllowed ? group.allowed : group.denied).push(key)
  }
  return Array.from(groups.values())
}

// What the app shows of a workspace and a clinic. notification_settings stays out on purpose:
// it holds the credentials that send messages.
const WORKSPACE_FIELDS = [
  'id', 'legacyId', 'owner_id', 'name', 'slug', 'description', 'logo_url', 'status', 'onboarding_completed',
  'onboarding_step', 'setup_started_at', 'setup_last_seen_at', 'setup_completed_at', 'archived_at',
  'pending_deletion_at', 'deleted_at', 'delete_after', 'created_at', 'updated_at',
]
const CLINIC_FIELDS = [
  'id', 'legacyId', 'workspace_id', 'name', 'slug', 'address', 'phone', 'email', 'is_active', 'currency', 'locale',
  'price_rounding', 'global_discount_config', 'auto_complete_appointments', 'created_at', 'updated_at',
]

export function pick(row: AccessRow, fields: string[]): AccessRow {
  return Object.fromEntries(fields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]))
}

export const publicWorkspace = (row: AccessRow) => pick(row, WORKSPACE_FIELDS)
export const publicClinic = (row: AccessRow) => pick(row, CLINIC_FIELDS)
