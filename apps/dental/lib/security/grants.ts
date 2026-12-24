/**
 * What somebody may give to others: never a clinic, a role or a permission beyond their own.
 *
 * A change is compared as a whole, with what the person could do before and after it in every
 * clinic that it reaches. Looking only at what the request brings leaves out what comes with a
 * role, and what stops being forbidden.
 */
import type { NextResponse } from 'next/server'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { userHasPermission, type Permission } from '@/lib/permissions'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { permissionsGained, readRules, type Person, type Rules, type Scope } from './role-rules'
import { invitationStatus } from './invitation-status'
import { readWorkspaceRows, teamError, type TeamActor } from './team'
import { CLINIC_ROLES } from './team-members'
import { listVisibleClinics } from './visible-clinics'

type Row = Record<string, unknown>
type Failure = { error: NextResponse }

const clinicNotAllowed = () => teamError(403, 'CLINIC_NOT_ALLOWED', 'You can only give access to your own clinics')
const roleAboveTheirs = () => teamError(403, 'CANNOT_GRANT', 'You cannot give a role above yours')
const permissionsBeyond = (permissions: Permission[]) =>
  teamError(403, 'CANNOT_GRANT', 'You cannot give permissions that you do not have', { permissions })

const allowedClinics = (membership?: StoredRow) => (membership?.allowed_clinics ?? []) as string[]
const enters = (membership: StoredRow, clinicId: string) =>
  allowedClinics(membership).length === 0 || allowedClinics(membership).includes(clinicId)

/** The clinics of a list that exist. An empty list means all of them. */
async function existingClinics(workspaceId: string, clinicIds: string[]): Promise<string[]> {
  const all = (await readWorkspaceRows('clinics', workspaceId)).map((clinic) => clinic.id)
  return clinicIds.length > 0 ? all.filter((id) => clinicIds.includes(id)) : all
}

/** People with a role of their own in a clinic. */
async function clinicTeam(clinicId: string): Promise<StoredRow[]> {
  return ((await listConvexDocumentsByClinic('clinic_users', clinicId)) as Row[])
    .map(toStoredRow)
    .filter((row) => row.is_active === true)
}
const inTeam = (team: StoredRow[], userId: unknown) => team.find((row) => row.user_id === userId) ?? null

/** A permission that the actor has in one clinic says nothing about the others. */
export async function holdsEverywhere(actor: TeamActor, clinicIds: string[]): Promise<boolean> {
  if (actor.isSuperUser) return true
  const clinics = await existingClinics(actor.workspaceId, clinicIds)
  const held = await Promise.all(clinics.map((id) => userHasPermission(actor.userId, id, actor.permission)))
  // Without a clinic there is nothing to compare with.
  return held.length > 0 && held.every(Boolean)
}

/** Somebody in one clinic, before and after. Without a "before" they could do nothing there. */
interface Change {
  clinicId: string
  before: Person | null
  after: Person
}

/** The permissions that the changes give and the actor does not have. */
async function beyondActor(actor: TeamActor, changes: Change[], rules: Rules, rulesAfter = rules): Promise<Permission[]> {
  const beyond = new Set<Permission>()
  await Promise.all(
    changes.map(async ({ clinicId, before, after }) => {
      const gained = permissionsGained(
        before && ((permission) => rules.can(before, permission)),
        (permission) => rulesAfter.can(after, permission)
      )
      const has = await Promise.all(gained.map((permission) => userHasPermission(actor.userId, clinicId, permission)))
      const rest = gained.filter((_, index) => !has[index])
      if (rest.length === 0) return
      const me = { workspace: actor.membership, clinic: inTeam(await clinicTeam(clinicId), actor.userId) }
      // An administrator who also works as a doctor still manages the team, and may hire people who
      // can do what administrators never could. What was taken away from them stays away.
      const isTheirs = (permission: Permission) =>
        rules.isAdmin(actor.membership) &&
        !rules.isTakenAway(me, permission) &&
        (rules.isOfAdmins(permission) || !rulesAfter.isWritten(after, permission))
      rest.filter((permission) => !isTheirs(permission)).forEach((permission) => beyond.add(permission))
    })
  )
  return Array.from(beyond).sort()
}

export interface Grant {
  scope: Scope
  role?: string | null
  customRoleId?: string | null
  permissions?: Record<string, boolean> | null
  /** An empty list means all the clinics of the workspace. */
  clinicIds?: string[]
  /** Somebody who is already in the workspace. What is not in the grant stays as they have it. */
  member?: StoredRow
}

/** Checks what somebody is about to receive. Returns the clinics to store. */
export async function checkGrant(actor: TeamActor, grant: Grant): Promise<{ clinicIds: string[] } | Failure> {
  const { scope, member } = grant
  const visible = (await listVisibleClinics(actor.userId, [actor.workspaceId])).map((clinic) => clinic.id)
  let clinicIds = Array.from(new Set(grant.clinicIds ?? []))
  if (clinicIds.some((id) => !visible.includes(id))) return { error: clinicNotAllowed() }
  if (clinicIds.length === 0 && !actor.isSuperUser && allowedClinics(actor.membership).length > 0) {
    // Who is limited to some clinics can only give those, even when asking for "all".
    const held = await Promise.all(visible.map((id) => userHasPermission(actor.userId, id, actor.permission)))
    clinicIds = visible.filter((_, index) => held[index])
    if (clinicIds.length === 0) return { error: clinicNotAllowed() }
  }

  // Without a list, the clinics are the ones that the person already has.
  const reach = member && grant.clinicIds === undefined ? allowedClinics(member) : clinicIds
  // Accepting an invitation to some clinics also gives a role in them.
  const opened = !member && reach.length > 0 && CLINIC_ROLES.includes(String(grant.role)) ? { role: grant.role } : null
  const changes = await Promise.all(
    (await existingClinics(actor.workspaceId, reach)).map(async (clinicId): Promise<Change & { current: Row | null }> => {
      const clinic = member ? inTeam(await clinicTeam(clinicId), member.user_id) : null
      const current = scope === 'workspace' ? (member ?? null) : clinic
      const next = {
        role: grant.role === undefined ? current?.role : grant.role,
        custom_role_id: grant.customRoleId === undefined ? current?.custom_role_id : grant.customRoleId,
        custom_permissions: grant.permissions === undefined ? current?.custom_permissions : grant.permissions,
      }
      return {
        clinicId,
        current,
        before: member && enters(member, clinicId) ? { workspace: member, clinic } : null,
        after:
          scope === 'workspace'
            ? { workspace: next, clinic: clinic ?? opened }
            : { workspace: member ?? { role: next.role === 'viewer' ? 'viewer' : 'editor' }, clinic: next },
      }
    })
  )

  const isNew = (field: 'role' | 'custom_role_id', value: unknown) =>
    Boolean(value) && changes.some(({ current }) => current?.[field] !== value)
  const customRole = (await readWorkspaceRows('custom_role_templates', actor.workspaceId)).find(
    (role) => role.id === grant.customRoleId && role.scope === scope && role.is_active !== false
  )
  const givesCustomRole = isNew('custom_role_id', grant.customRoleId)
  if (givesCustomRole && !customRole) {
    return { error: teamError(400, 'CUSTOM_ROLE_NOT_FOUND', 'The custom role does not exist') }
  }
  if (actor.isSuperUser) return { clinicIds }
  if (!(await holdsEverywhere(actor, reach))) return { error: clinicNotAllowed() }

  const { rules } = await readRules(actor.workspaceId)
  const namesAdmin = (grant.role === 'admin' && isNew('role', 'admin')) || (givesCustomRole && customRole?.base_role === 'admin')
  if (namesAdmin && !rules.isAdmin(actor.membership)) return { error: roleAboveTheirs() }
  const beyond = await beyondActor(actor, changes, rules)
  return beyond.length > 0 ? { error: permissionsBeyond(beyond) } : { clinicIds }
}

/**
 * Checks a custom role before storing it. A change in one that exists reaches at once everybody
 * who has it, also the actor.
 */
export async function checkCustomRole(actor: TeamActor, role: StoredRow, stored?: StoredRow): Promise<NextResponse | null> {
  if (actor.isSuperUser) return null
  const [{ rules, rulesWith }, members, clinics] = await Promise.all([
    readRules(actor.workspaceId),
    readWorkspaceRows('workspace_users', actor.workspaceId),
    existingClinics(actor.workspaceId, []),
  ])
  if (role.base_role === 'admin' && stored?.base_role !== 'admin' && !rules.isAdmin(actor.membership)) return roleAboveTheirs()

  const holders = await Promise.all(
    clinics.map(async (clinicId) => {
      const team = await clinicTeam(clinicId)
      return members
        .filter((member) => member.is_active === true && enters(member, clinicId))
        .map((member) => ({ workspace: member, clinic: inTeam(team, member.user_id) }))
        .filter(({ workspace, clinic }) => [workspace.custom_role_id, clinic?.custom_role_id].includes(role.id))
        .map((person): Change => ({ clinicId, before: person, after: person }))
    })
  )
  // Whoever was invited with it has it as soon as they accept.
  const waiting = (await readWorkspaceRows('invitations', actor.workspaceId))
    .filter((row) => row.custom_role_id === role.id && invitationStatus(row) === 'pending')
    .flatMap((invitation) => {
      const invited = [invitation.clinic_id, ...((invitation.clinic_ids ?? []) as unknown[])].filter(Boolean)
      const access = { role: invitation.role, custom_role_id: role.id, custom_permissions: invitation.custom_permissions }
      const person: Person = invitation.clinic_id
        ? { workspace: { role: invitation.role === 'viewer' ? 'viewer' : 'editor' }, clinic: access }
        : { workspace: access }
      return clinics
        .filter((clinicId) => invited.length === 0 || invited.includes(clinicId))
        .map((clinicId): Change => ({ clinicId, before: person, after: person }))
    })
  const changes = [...holders.flat(), ...waiting]
  if (changes.length > 0 && !(await holdsEverywhere(actor, changes.map(({ clinicId }) => clinicId)))) {
    return teamError(403, 'OTHER_CLINICS', 'The role is also used in clinics that you do not manage')
  }

  // Whoever receives it later.
  const somebody: Person =
    role.scope === 'workspace'
      ? { workspace: { custom_role_id: role.id } }
      : { workspace: { role: 'editor' }, clinic: { custom_role_id: role.id } }
  changes.push({ clinicId: actor.clinicId, before: stored ? somebody : null, after: somebody })
  const beyond = await beyondActor(actor, changes, rules, rulesWith(role))
  return beyond.length > 0 ? permissionsBeyond(beyond) : null
}
