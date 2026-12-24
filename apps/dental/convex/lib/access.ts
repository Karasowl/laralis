import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { query } from '../_generated/server'
import { groupRoleGrants, rowId, type AccessRow, type AccessSnapshot } from './accessRules'
import { assertServerSecret } from './serverSecret'

const PRIVILEGED_ROLES = new Set(['owner', 'super_admin'])

// What the app shows of a workspace and a clinic. notification_settings stays out on purpose:
// it holds the credentials that send messages.
const WORKSPACE_FIELDS = [
  'id', 'legacyId', 'owner_id', 'name', 'slug', 'description', 'logo_url', 'status', 'onboarding_completed',
  'onboarding_step', 'setup_started_at', 'setup_last_seen_at', 'setup_completed_at', 'archived_at',
  'pending_deletion_at', 'deleted_at', 'delete_after', 'created_at', 'updated_at',
]
const CLINIC_FIELDS = [
  'id', 'legacyId', 'workspace_id', 'name', 'slug', 'address', 'phone', 'email', 'is_active', 'currency', 'locale',
  'price_rounding', 'global_discount_config', 'created_at', 'updated_at',
]
const MEMBERSHIP_FIELDS = [
  'id', 'workspace_id', 'clinic_id', 'role', 'is_active', 'allowed_clinics', 'custom_permissions', 'custom_role_id',
]

/**
 * Everything the Next.js server needs to authorize one request, in one query and through indexes.
 *
 * Without userId it answers for the person who signed in with @convex-dev/auth, whose token Convex
 * has already verified, and returns null when there is none. With userId it answers for a user whose
 * identity the server verified on its own (the HMAC session).
 */
export const forRequest = query({
  args: { secret: v.string(), userId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<AccessSnapshot | null> => {
    assertServerSecret(args.secret)
    if (args.userId) return loadAccess(ctx, args.userId)

    const authUserId = await getAuthUserId(ctx)
    const authUser = authUserId ? ((await ctx.db.get(authUserId)) as AccessRow | null) : null
    if (!authUser) return null
    // Migrated users keep the id that every membership row points to. Newer ones use their Convex id.
    const userId = authUser.legacyId != null ? String(authUser.legacyId) : String(authUser._id)
    return loadAccess(ctx, userId, authUser.email != null ? String(authUser.email) : null)
  },
})

async function loadAccess(ctx: any, userId: string, email?: string | null): Promise<AccessSnapshot> {
  const [profile, ownedWorkspaces, workspaceUsers, workspaceMembers, clinicUsers] = await Promise.all([
    findRow(ctx, 'supabase_auth_users', userId),
    rowsBy(ctx, 'workspaces', 'by_owner', 'owner_id', userId),
    rowsBy(ctx, 'workspace_users', 'by_user', 'user_id', userId),
    rowsBy(ctx, 'workspace_members', 'by_user', 'user_id', userId),
    rowsBy(ctx, 'clinic_users', 'by_user', 'user_id', userId),
  ])
  const [workspaces, clinics] = await Promise.all([
    loadWorkspaces(ctx, ownedWorkspaces, [...workspaceUsers, ...workspaceMembers]),
    loadClinics(ctx, [...ownedWorkspaces, ...workspaceUsers, ...workspaceMembers], clinicUsers),
  ])

  // Owners and super admins can do everything, so their role rows are never read.
  const members = workspaceUsers.filter((row) => row.is_active === true && !PRIVILEGED_ROLES.has(row.role))
  const roleHolders = [...members, ...(members.length > 0 ? clinicUsers : [])]
  const customRoles = await loadAll(roleHolders.map((row) => row.custom_role_id), (id) =>
    findRow(ctx, 'custom_role_templates', id)
  )
  const roleRows = await loadAll(
    [...roleHolders.map((row) => row.role), ...customRoles.map((row) => row.base_role)],
    (role) => rowsBy(ctx, 'role_permissions', 'by_role', 'role', role)
  )

  return {
    userId,
    email: email ?? (typeof profile?.email === 'string' ? profile.email : null),
    userMetadata: profile?.user_metadata ?? profile?.raw_user_meta_data ?? {},
    workspaces: workspaces.map((row) => pick(row, WORKSPACE_FIELDS)),
    workspaceUsers: workspaceUsers.map((row) => pick(row, MEMBERSHIP_FIELDS)),
    workspaceMembers: workspaceMembers.map((row) => pick(row, MEMBERSHIP_FIELDS)),
    clinicUsers: clinicUsers.map((row) => pick(row, MEMBERSHIP_FIELDS)),
    clinics: clinics.map((row) => pick(row, CLINIC_FIELDS)),
    roleGrants: groupRoleGrants(roleRows.flat()),
    customRoles: customRoles.map((row) =>
      pick(row, ['id', 'legacyId', 'scope', 'base_role', 'permissions', 'is_active'])
    ),
  }
}

async function loadWorkspaces(ctx: any, owned: AccessRow[], memberships: AccessRow[]) {
  const known = new Set(owned.map(rowId))
  const others = await loadAll(
    memberships.map((row) => row.workspace_id).filter((id) => !known.has(String(id))),
    (id) => findRow(ctx, 'workspaces', id)
  )
  return oldestFirst([...owned, ...others])
}

async function loadClinics(ctx: any, workspaceRows: AccessRow[], clinicUsers: AccessRow[]) {
  const byWorkspace = await loadAll(
    workspaceRows.map((row) => row.workspace_id ?? row.id ?? row.legacyId),
    (id) => rowsBy(ctx, 'clinics', 'by_workspace', 'workspace_id', id)
  )
  const direct = await loadAll(clinicUsers.map((row) => row.clinic_id), (id) => findRow(ctx, 'clinics', id))
  return oldestFirst([...byWorkspace.flat(), ...direct])
}

function oldestFirst(rows: AccessRow[]) {
  const unique = new Map(rows.map((row) => [String(row._id), row]))
  return Array.from(unique.values()).sort((left, right) => left._creationTime - right._creationTime)
}

async function rowsBy(ctx: any, table: string, index: string, field: string, value: string) {
  return (await ctx.db
    .query(table)
    .withIndex(index, (q: any) => q.eq(field, value))
    .collect()) as AccessRow[]
}

async function findRow(ctx: any, table: string, id: string): Promise<AccessRow | null> {
  const lookup = (index: string, field: string) =>
    ctx.db.query(table).withIndex(index, (q: any) => q.eq(field, id)).first()
  return (await lookup('by_legacyId', 'legacyId')) ?? (await lookup('by_row_id', 'id'))
}

/** Loads each distinct id once, in parallel, and leaves out what does not exist. */
async function loadAll<T>(ids: unknown[], load: (id: string) => Promise<T | null>): Promise<T[]> {
  const distinct = Array.from(new Set(ids.filter((id) => id != null && id !== '').map(String)))
  return (await Promise.all(distinct.map(load))).filter((row): row is Awaited<T> => row !== null) as T[]
}

function pick(row: AccessRow, fields: string[]): AccessRow {
  return Object.fromEntries(fields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]))
}
