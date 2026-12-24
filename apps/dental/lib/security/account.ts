/**
 * The account of whoever is signed in: their password, their sessions, their profile and
 * deleting it. The passwords live in Convex Auth. People who came from the previous system can
 * also have one in auth_password_credentials, and both open the door: a change goes to both.
 */
import type { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import { makeFunctionReference } from 'convex/server'
import {
  CONVEX_SESSION_COOKIE_NAME,
  createConvexSessionToken,
  getConvexSessionFromCookieStore,
} from '@/lib/auth/convex-session'
import { hashPasswordForBridge, verifyBridgePassword } from '@/lib/auth/password-bridge'
import {
  getConvexDocumentByLegacyId,
  getConvexHttpClient,
  listConvexDocumentsByWorkspace,
  listConvexTable,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { rateLimit } from '@/lib/rate-limit'
import { countWorkspaceCriticalRows, deleteWorkspaceTrees } from '@/lib/workspace-lifecycle'

type Row = Record<string, unknown>
type CookieStore = ReturnType<typeof cookies>
export type PasswordAnswer = 'OK' | 'WRONG' | 'TOO_MANY' | 'NONE'

export const MIN_PASSWORD_LENGTH = 8

const checkPasswordRef = makeFunctionReference<'action'>('account:checkPassword')
const closeSessionsRef = makeFunctionReference<'action'>('account:closeSessions')
const removeRef = makeFunctionReference<'mutation'>('account:remove')
const credentialRef = makeFunctionReference<'query'>('authBridge:credentialByEmail')
const saveCredentialRef = makeFunctionReference<'mutation'>('authBridge:upsertPasswordCredential')

const secret = () => process.env.CONVEX_AUTH_BRIDGE_SECRET ?? ''

interface PreviousCredential {
  supabaseUserId: string
  passwordHash: string
  passwordSalt: string
  algorithm: string
  userMetadata?: Row
}

const previousCredential = (email: string) =>
  getConvexHttpClient().query(credentialRef, { secret: secret(), email }) as Promise<PreviousCredential | null>

async function savePreviousCredential(email: string, credential: PreviousCredential, change: Partial<PreviousCredential>) {
  const { supabaseUserId, passwordHash, passwordSalt, algorithm, userMetadata } = { ...credential, ...change }
  await getConvexHttpClient().mutation(saveCredentialRef, {
    secret: secret(),
    email,
    supabaseUserId,
    passwordHash,
    passwordSalt,
    algorithm,
    userMetadata: userMetadata ?? {},
  })
}

// Convex Auth stops whoever fails too many times. This does it for the passwords of the previous system.
const attempts = rateLimit({ uniqueTokenPerInterval: 20, interval: 60_000 })

export async function canTryPreviousPassword(request: NextRequest, email: string): Promise<boolean> {
  return (await attempts.check(request, undefined, `previous-password:${email.toLowerCase()}`)).success
}

export async function checkPassword(request: NextRequest, email: string, password: string): Promise<PasswordAnswer> {
  const answer = (await getConvexHttpClient().action(checkPasswordRef, { secret: secret(), email, password })) as PasswordAnswer
  if (answer === 'OK' || answer === 'TOO_MANY') return answer
  const previous = await previousCredential(email)
  if (!previous) return answer
  if (!(await canTryPreviousPassword(request, email))) return 'TOO_MANY'
  return (await verifyBridgePassword(password, previous.passwordHash, previous.passwordSalt)) ? 'OK' : 'WRONG'
}

/**
 * Changes the password and signs out everywhere else. If it fails, repeating it finishes the work.
 * Says whether all the other sessions were closed.
 */
export async function changePassword(email: string, newPassword: string, keepSessionId?: string): Promise<boolean> {
  const previous = await previousCredential(email)
  if (previous) await savePreviousCredential(email, previous, await hashPasswordForBridge(newPassword))
  await getConvexHttpClient().action(closeSessionsRef, { secret: secret(), email, newPassword, keepSessionId })
  return !previous
}

/** Says whether all of them were closed. */
export async function closeOtherSessions(email: string, keepSessionId?: string): Promise<boolean> {
  const [, previous] = await Promise.all([
    getConvexHttpClient().action(closeSessionsRef, { secret: secret(), email, keepSessionId }),
    previousCredential(email),
  ])
  return !previous
}

/** Id of the Convex Auth session of this browser, from its token. */
export async function currentSessionId(): Promise<string | undefined> {
  const { convexAuthNextjsToken } = await import('@convex-dev/auth/nextjs/server')
  const [, payload] = ((await convexAuthNextjsToken()) ?? '').split('.')
  if (!payload) return undefined
  const { sub } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string }
  return sub?.split('|')[1]
}

export interface Profile {
  first_name: string
  last_name: string
  phone: string
}

/** Stores the profile and returns all that is known of the person. */
export async function saveProfile(user: { id: string; email?: string | null }, profile: Profile): Promise<Row> {
  const now = new Date().toISOString()
  const stored = (await getConvexDocumentByLegacyId('supabase_auth_users', user.id)) as Row | null
  const metadata = {
    ...((stored?.user_metadata ?? stored?.raw_user_meta_data ?? {}) as Row),
    ...profile,
    full_name: `${profile.first_name} ${profile.last_name}`.trim(),
  }
  await upsertConvexDocumentByLegacyId('supabase_auth_users', user.id, {
    // People who registered after the change of system do not have this row yet.
    ...(stored ? {} : { created_at: now }),
    id: user.id,
    email: stored?.email ?? user.email ?? null,
    user_metadata: metadata,
    updated_at: now,
  })
  const previous = user.email ? await previousCredential(user.email) : null
  if (user.email && previous) await savePreviousCredential(user.email, previous, { userMetadata: metadata })
  return metadata
}

/** The session of the previous system carries the profile inside. Returns it with the new one and the same end, or null. */
export async function sessionWithProfile(cookieStore: CookieStore, userMetadata: Row) {
  const session = await getConvexSessionFromCookieStore(cookieStore)
  const sessionSecret = process.env.CONVEX_AUTH_SESSION_SECRET
  if (!session || !sessionSecret) return null
  return {
    name: CONVEX_SESSION_COOKIE_NAME,
    value: await createConvexSessionToken({ ...session, userMetadata }, sessionSecret),
    maxAge: session.endsWithBrowser ? undefined : session.exp - Math.floor(Date.now() / 1000),
  }
}

const ownedWorkspaces = async (userId: string) =>
  ((await listConvexTable('workspaces', 10_000)) as Row[]).filter((workspace) => workspace.owner_id === userId)

/** What disappears with the account, to show it before. */
export async function accountContents(userId: string) {
  return Promise.all(
    (await ownedWorkspaces(userId)).map(async (workspace) => {
      const id = String(workspace.id)
      const [{ clinicIds, patients }, team] = await Promise.all([
        countWorkspaceCriticalRows(id),
        listConvexDocumentsByWorkspace('workspace_users', id) as Promise<Row[]>,
      ])
      const teammates = new Set(team.filter((row) => row.is_active && row.user_id !== userId).map((row) => row.user_id))
      return { id, name: String(workspace.name ?? ''), clinics: clinicIds.length, patients, teammates: teammates.size }
    })
  )
}

/**
 * Deletes the workspaces of the person and then the person. The first call only checks that the
 * second step is possible: nobody can lose their data and keep an account that cannot be deleted.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const remove = (dryRun: boolean) => getConvexHttpClient().mutation(removeRef, { secret: secret(), userId, dryRun })
  await remove(true)
  await deleteWorkspaceTrees((await ownedWorkspaces(userId)).map((workspace) => String(workspace.id)))
  await remove(false)
}
