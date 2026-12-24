/**
 * Changes to memberships. Access depends on several rows (workspace_users, clinic_users, the
 * old workspace_members and the devices that get notices), so each change stores all of them
 * or none.
 */
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic } from '@/lib/convex/server'
import { applyAllOrNothing, toStoredRow, type RowOperation, type StoredRow } from '@/lib/snapshots'
import { readWorkspaceRows } from './team'

type Row = Record<string, unknown>

/** The clinic roles that exist. "editor" only makes sense for the whole workspace. */
export const CLINIC_ROLES = ['admin', 'doctor', 'assistant', 'receptionist', 'viewer']

async function readClinicTable(table: string, clinicIds: string[]): Promise<StoredRow[]> {
  const rows = await Promise.all(clinicIds.map((id) => listConvexDocumentsByClinic(table, id) as Promise<Row[]>))
  return rows.flat().map(toStoredRow)
}

/** Collects changes to rows and stores them as a unit. */
function changeSet() {
  const operations: RowOperation[] = []
  const before = new Map<string, StoredRow>()
  return {
    update(table: string, row: StoredRow, changes: Row) {
      before.set(`${table}/${row.id}`, row)
      operations.push({ op: 'put', table, row: { ...row, ...changes, updated_at: new Date().toISOString() } })
    },
    insert(table: string, row: Row) {
      const now = new Date().toISOString()
      const inserted = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row }
      operations.push({ op: 'put', table, row: inserted })
      return inserted
    },
    save: () => applyAllOrNothing(operations, (table, id) => before.get(`${table}/${id}`)),
  }
}

type ChangeSet = ReturnType<typeof changeSet>

/** Takes away the direct access to these clinics and the notices they send to the person's devices. */
async function closeClinics(changes: ChangeSet, userId: unknown, clinicIds: string[]) {
  for (const table of ['clinic_users', 'push_subscriptions']) {
    for (const row of await readClinicTable(table, clinicIds)) {
      if (row.user_id === userId && row.is_active !== false) changes.update(table, row, { is_active: false })
    }
  }
}

async function closeWorkspace(changes: ChangeSet, member: StoredRow) {
  const workspaceId = String(member.workspace_id)
  changes.update('workspace_users', member, { is_active: false })
  for (const row of await readWorkspaceRows('workspace_members', workspaceId)) {
    if (row.user_id === member.user_id && row.is_active !== false) {
      changes.update('workspace_members', row, { is_active: false })
    }
  }
  const clinics = await readWorkspaceRows('clinics', workspaceId)
  await closeClinics(changes, member.user_id, clinics.map((clinic) => clinic.id))
}

/** The person can no longer enter any clinic of the workspace. */
export async function removeFromWorkspace(member: StoredRow) {
  const changes = changeSet()
  await closeWorkspace(changes, member)
  await changes.save()
}

/** Changes a membership of the workspace. A clinic that is no longer allowed is closed too. */
export async function updateWorkspaceMember(member: StoredRow, patch: Row) {
  const changes = changeSet()
  changes.update('workspace_users', member, patch)
  const allowed = (patch.allowed_clinics ?? []) as string[]
  if (allowed.length > 0) {
    const clinics = await readWorkspaceRows('clinics', String(member.workspace_id))
    const closed = clinics.map((clinic) => clinic.id).filter((id) => !allowed.includes(id))
    await closeClinics(changes, member.user_id, closed)
  }
  await changes.save()
}

/**
 * The person can no longer enter this clinic. Without another one to go to, they leave the
 * workspace: an empty list of allowed clinics would mean all of them.
 */
export async function removeFromClinic(clinicMember: StoredRow, workspaceId: string) {
  const clinicId = String(clinicMember.clinic_id)
  const changes = changeSet()
  const [clinics, members] = await Promise.all([
    readWorkspaceRows('clinics', workspaceId),
    readWorkspaceRows('workspace_users', workspaceId),
  ])
  const member = members.find((row) => row.user_id === clinicMember.user_id && row.is_active === true)
  const allowed = (member?.allowed_clinics ?? []) as string[]
  const remaining = clinics
    .map((clinic) => clinic.id)
    .filter((id) => id !== clinicId && (allowed.length === 0 || allowed.includes(id)))

  if (member && remaining.length === 0) {
    await closeWorkspace(changes, member)
  } else {
    if (member) changes.update('workspace_users', member, { allowed_clinics: remaining })
    await closeClinics(changes, clinicMember.user_id, [clinicId])
  }
  await changes.save()
}

export interface ClinicAccess {
  role: string
  custom_permissions?: Record<string, boolean> | null
  custom_role_id?: string | null
  can_access_all_patients?: boolean
  assigned_chair?: string | null
}

function openClinic(changes: ChangeSet, rows: StoredRow[], clinicId: string, userId: string, access: ClinicAccess) {
  const values = {
    role: access.role,
    custom_permissions: access.custom_permissions ?? null,
    custom_role_id: access.custom_role_id ?? null,
    can_access_all_patients: access.can_access_all_patients ?? access.role === 'doctor',
    assigned_chair: access.assigned_chair ?? null,
    is_active: true,
    joined_at: new Date().toISOString(),
  }
  const existing = rows.find((row) => row.clinic_id === clinicId && row.user_id === userId)
  if (!existing) return changes.insert('clinic_users', { clinic_id: clinicId, user_id: userId, schedule: {}, ...values })
  changes.update('clinic_users', existing, values)
  return { ...existing, ...values }
}

/** Gives a member of the workspace a role in one clinic, also if they had left it before. */
export async function addToClinic(member: StoredRow, clinicId: string, access: ClinicAccess) {
  const changes = changeSet()
  const rows = await readClinicTable('clinic_users', [clinicId])
  const stored = openClinic(changes, rows, clinicId, String(member.user_id), access)
  const allowed = (member.allowed_clinics ?? []) as string[]
  if (allowed.length > 0 && !allowed.includes(clinicId)) {
    changes.update('workspace_users', member, { allowed_clinics: [...allowed, clinicId] })
  }
  await changes.save()
  return stored
}

/**
 * Turns an invitation into access. Somebody who comes back gets what this invitation says and
 * not what they had before. Returns false when none of its clinics exists any more.
 */
export async function acceptInvitation(invitation: StoredRow, userId: string): Promise<boolean> {
  const workspaceId = String(invitation.workspace_id)
  const [clinics, members, template] = await Promise.all([
    readWorkspaceRows('clinics', workspaceId),
    readWorkspaceRows('workspace_users', workspaceId),
    invitation.custom_role_id
      ? (getConvexDocumentByLegacyId('custom_role_templates', String(invitation.custom_role_id)) as Promise<Row | null>)
      : null,
  ])
  const invited = Array.from(new Set([invitation.clinic_id, ...((invitation.clinic_ids ?? []) as string[])])).filter(Boolean)
  // Only clinics of this workspace, whatever the invitation says.
  const clinicIds = invited.map(String).filter((id) => clinics.some((clinic) => clinic.id === id))
  if (invited.length > 0 && clinicIds.length === 0) return false

  const isClinicInvite = Boolean(invitation.clinic_id)
  const role = String(invitation.role)
  const permissions = (invitation.custom_permissions ?? null) as Record<string, boolean> | null
  const customRoleId = template?.workspace_id === workspaceId ? String(invitation.custom_role_id) : null
  const workspaceAccess = {
    // A role in a clinic needs a membership of the workspace that adds nothing by itself.
    role: isClinicInvite ? (role === 'viewer' ? 'viewer' : 'editor') : role,
    custom_permissions: isClinicInvite ? null : permissions,
    custom_role_id: isClinicInvite ? null : customRoleId,
  }

  const changes = changeSet()
  const member = members.find((row) => row.user_id === userId)
  if (!member) {
    changes.insert('workspace_users', {
      workspace_id: workspaceId,
      user_id: userId,
      ...workspaceAccess,
      allowed_clinics: clinicIds,
      is_active: true,
      joined_at: new Date().toISOString(),
    })
  } else if (member.is_active !== true) {
    changes.update('workspace_users', member, { ...workspaceAccess, allowed_clinics: clinicIds, is_active: true })
  } else {
    // Already in the team: the invitation adds clinics, and a new role unless they are the owner.
    const allowed = (member.allowed_clinics ?? []) as string[]
    const keepsRole = isClinicInvite || ['owner', 'super_admin'].includes(String(member.role))
    changes.update('workspace_users', member, {
      ...(keepsRole ? {} : workspaceAccess),
      allowed_clinics:
        allowed.length === 0 || clinicIds.length === 0 ? [] : Array.from(new Set([...allowed, ...clinicIds])),
    })
  }

  if (CLINIC_ROLES.includes(role)) {
    const rows = await readClinicTable('clinic_users', clinicIds)
    for (const clinicId of clinicIds) {
      openClinic(changes, rows, clinicId, userId, {
        role,
        custom_permissions: isClinicInvite ? permissions : null,
        custom_role_id: isClinicInvite ? customRoleId : null,
      })
    }
  }
  changes.update('invitations', invitation, { accepted_at: new Date().toISOString() })
  await changes.save()
  return true
}
