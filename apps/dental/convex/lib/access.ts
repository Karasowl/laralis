import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { query } from '../_generated/server'
import { groupRoleGrants, type AccessRow, type AccessSnapshot } from './accessRules'
import { assertServerSecret } from './serverSecret'

const PRIVILEGED_ROLES = new Set(['owner', 'super_admin'])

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

/** Every permission that exists, as "resource.action" keys. */
export const permissionKeys = query({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<string[]> => {
    assertServerSecret(args.secret)
    const rows = (await ctx.db.query('role_permissions' as any).collect()) as AccessRow[]
    return Array.from(new Set(rows.map((row) => `${row.resource}.${row.action}`)))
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
  const clinics = await loadClinics(ctx, [...ownedWorkspaces, ...workspaceUsers, ...workspaceMembers], clinicUsers)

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
    ownedWorkspaces: ownedWorkspaces.map((row) => pick(row, ['id', 'legacyId', 'status'])),
    workspaceUsers: workspaceUsers.map(toMembership),
    workspaceMembers: workspaceMembers.map(toMembership),
    clinicUsers: clinicUsers.map(toMembership),
    clinics: clinics.map((row) => pick(row, ['id', 'legacyId', 'workspace_id', 'is_active'])),
    roleGrants: groupRoleGrants(roleRows.flat()),
    customRoles: customRoles.map((row) =>
      pick(row, ['id', 'legacyId', 'scope', 'base_role', 'permissions', 'is_active'])
    ),
  }
}

async function loadClinics(ctx: any, workspaceRows: AccessRow[], clinicUsers: AccessRow[]) {
  const byWorkspace = await loadAll(
    workspaceRows.map((row) => row.workspace_id ?? row.id ?? row.legacyId),
    (id) => rowsBy(ctx, 'clinics', 'by_workspace', 'workspace_id', id)
  )
  const direct = await loadAll(clinicUsers.map((row) => row.clinic_id), (id) => findRow(ctx, 'clinics', id))
  const unique = new Map([...byWorkspace.flat(), ...direct].map((row) => [String(row._id), row]))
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

function toMembership(row: AccessRow) {
  return pick(row, [
    'id', 'workspace_id', 'clinic_id', 'role', 'is_active', 'allowed_clinics', 'custom_permissions', 'custom_role_id',
  ])
}

function pick(row: AccessRow, fields: string[]): AccessRow {
  return Object.fromEntries(fields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]))
}
