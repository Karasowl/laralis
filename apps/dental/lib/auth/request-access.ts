import { cookies } from 'next/headers'
import { makeFunctionReference } from 'convex/server'
import { groupRoleGrants, type AccessRow, type AccessSnapshot } from '@/convex/lib/accessRules'
import { createSignedInConvexClient, getConvexBridgeSecret, getConvexHttpClient } from '@/lib/convex/client'
import { withPreviousFunction } from '@/lib/convex/deployed'

/**
 * Who is asking and what they can reach, loaded from Convex once per HTTP request.
 *
 * Resolving the session, the clinic and each permission used to be separate queries, one after the
 * other, in every API route. All of them are answered from this snapshot, which lives as long as the
 * request and is never shared with another one: the next request reads the memberships again.
 */

// String references: the generated API only knows these modules after a Convex deploy.
const accessRef = makeFunctionReference<'query'>('lib/access:forRequest')
const permissionKeysRef = makeFunctionReference<'query'>('lib/access:permissionKeys')
const previousIdentityRef = makeFunctionReference<'query'>('authMigration:currentUserLegacyId')
const previousAccessRef = makeFunctionReference<'query'>('authBridge:contextForUser')
const listTableRef = makeFunctionReference<'query'>('migration:listTable')

type Memory = Map<string, Promise<unknown>>
const memoryByRequest = new WeakMap<object, Memory>()

/** cookies() returns the same object during a whole request and throws outside of one. */
function requestMemory(): Memory | null {
  let request: object
  try {
    request = cookies()
  } catch {
    return null
  }
  const memory = memoryByRequest.get(request) ?? new Map()
  memoryByRequest.set(request, memory)
  return memory
}

function oncePerRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const memory = requestMemory()
  if (!memory) return load()
  const known = memory.get(key) as Promise<T> | undefined
  if (known) return known

  const pending = load()
  memory.set(key, pending)
  // A failure is not an answer: the next caller tries again.
  pending.catch(() => memory.delete(key))
  return pending
}

/** Call it after changing a membership, a role, a clinic or a workspace inside a request. */
export function forgetRequestAccess() {
  requestMemory()?.clear()
}

/** Access of the person signed in with @convex-dev/auth, or null when there is no session. */
export function getSignedInAccess(): Promise<AccessSnapshot | null> {
  return oncePerRequest('signed-in', async () => {
    const { convexAuthNextjsToken } = await import('@convex-dev/auth/nextjs/server')
    const token = await convexAuthNextjsToken()
    const client = token ? createSignedInConvexClient(token) : null
    if (!token || !client) return null

    const access = await withPreviousFunction(
      'lib/access:forRequest',
      () => client.query(accessRef, { secret: getConvexBridgeSecret() }) as Promise<AccessSnapshot | null>,
      async () => {
        const identity = await client.query(previousIdentityRef, {})
        const userId = identity ? identity.legacyId ?? extractConvexAuthUserId(token) : null
        return userId ? loadPreviousAccess(userId, identity.email ?? null) : null
      }
    )
    // Permission checks ask by user id. This is the same person, so they reuse the answer.
    if (access) requestMemory()?.set(`user:${access.userId}`, Promise.resolve(access))
    return access
  })
}

/** Access of a user whose identity is already verified, for example by the signed session cookie. */
export function getUserAccess(userId: string): Promise<AccessSnapshot> {
  return oncePerRequest(`user:${userId}`, () =>
    withPreviousFunction(
      'lib/access:forRequest',
      () =>
        getConvexHttpClient().query(accessRef, { secret: getConvexBridgeSecret(), userId }) as Promise<AccessSnapshot>,
      () => loadPreviousAccess(userId, null)
    )
  )
}

/** Every permission that exists, as "resource.action" keys. */
export function getPermissionKeys(): Promise<string[]> {
  const secret = getConvexBridgeSecret()
  return withPreviousFunction(
    'lib/access:permissionKeys',
    () => getConvexHttpClient().query(permissionKeysRef, { secret }) as Promise<string[]>,
    async () => {
      const rows = (await getConvexHttpClient().query(listTableRef, {
        secret,
        table: 'role_permissions',
        limit: 8000,
      })) as AccessRow[]
      return Array.from(new Set(rows.map((row) => `${row.resource}.${row.action}`)))
    }
  )
}

/** Whether an error means that the session is not valid, as opposed to Convex not answering. */
export function isInvalidSessionError(error: unknown) {
  return error instanceof Error && /"code":"(Unauthenticated|InvalidAuthHeader)"/.test(error.message)
}

export function extractConvexAuthUserId(token: string): string | null {
  try {
    const payloadPart = token.split('.')[1]
    if (!payloadPart) return null
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as { sub?: unknown }
    if (typeof payload.sub !== 'string') return null
    const userId = payload.sub.split('|')[0]
    return userId || null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// While the Convex deployment does not have lib/access.ts
// ---------------------------------------------------------------------------

/** The snapshot built from the query that answered before. It leaves out inactive memberships. */
async function loadPreviousAccess(userId: string, email: string | null): Promise<AccessSnapshot> {
  const context = (await getConvexHttpClient().query(previousAccessRef, {
    secret: getConvexBridgeSecret(),
    userId,
  })) as AccessRow
  const customRoles = (await getConvexHttpClient().query(listTableRef, {
    secret: getConvexBridgeSecret(),
    table: 'custom_role_templates',
    limit: 8000,
  })) as AccessRow[]
  return {
    userId,
    email: email ?? context.user?.email ?? null,
    userMetadata: context.user?.user_metadata ?? context.user?.raw_user_meta_data ?? {},
    ownedWorkspaces: context.workspaces ?? [],
    workspaceUsers: context.workspaceUsers ?? [],
    workspaceMembers: context.workspaceMembers ?? [],
    clinicUsers: context.clinicUsers ?? [],
    clinics: context.clinics ?? [],
    roleGrants: groupRoleGrants(context.rolePermissions ?? []),
    customRoles,
  }
}
