import { v } from 'convex/values'
import { invalidateSessions, modifyAccountCredentials, retrieveAccount } from '@convex-dev/auth/server'
import { action, mutation } from './_generated/server'
import type { ActionCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'

/**
 * The account of a person who is already signed in: check and change their password, close
 * their sessions and delete their account.
 *
 * The Next.js server knows who is asking and calls these functions with the shared secret.
 * The passwords are checked and stored by @convex-dev/auth, which also stops whoever tries
 * too many wrong ones.
 */

const PROVIDER = 'password'

function assertSecret(secret: string) {
  const expected = process.env.CONVEX_AUTH_BRIDGE_SECRET
  if (!expected || secret !== expected) throw new Error('Unauthorized account request')
}

const ANSWERS: Record<string, 'NONE' | 'WRONG' | 'TOO_MANY'> = {
  InvalidAccountId: 'NONE',
  InvalidSecret: 'WRONG',
  TooManyFailedAttempts: 'TOO_MANY',
}

async function findAccount(ctx: ActionCtx, email: string, password?: string) {
  const retrieve = (secret?: string) => retrieveAccount(ctx, { provider: PROVIDER, account: { id: email, secret } })
  try {
    const { account, user } = await retrieve()
    // Anybody can start signing up with an e-mail. Until its code is confirmed it opens nothing.
    if (!account.emailVerified) return { answer: 'NONE' as const, userId: null }
    if (password !== undefined) await retrieve(password)
    return { answer: 'OK' as const, userId: user._id }
  } catch (error) {
    const answer = error instanceof Error ? ANSWERS[error.message] : undefined
    if (!answer) throw error
    return { answer, userId: null }
  }
}

/** NONE means that this person has no password here, only the one of the previous system. */
export const checkPassword = action({
  args: { secret: v.string(), email: v.string(), password: v.string() },
  handler: async (ctx, args): Promise<'OK' | 'NONE' | 'WRONG' | 'TOO_MANY'> => {
    assertSecret(args.secret)
    return (await findAccount(ctx, args.email, args.password)).answer
  },
})

/** Closes every session of the person except one. Says whether they have an account here. */
export const closeSessions = action({
  args: {
    secret: v.string(),
    email: v.string(),
    keepSessionId: v.optional(v.string()),
    /** When present, it becomes the password before closing the sessions. */
    newPassword: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<boolean> => {
    assertSecret(args.secret)
    const { userId } = await findAccount(ctx, args.email)
    if (!userId) return false
    if (args.newPassword) {
      await modifyAccountCredentials(ctx, {
        provider: PROVIDER,
        account: { id: args.email, secret: args.newPassword },
      })
    }
    const except = args.keepSessionId ? [args.keepSessionId as Id<'authSessions'>] : []
    await invalidateSessions(ctx, { userId, except })
    return true
  },
})

// Rows that only say what this person can open or how they like the app.
const PERSONAL_TABLES = ['workspace_users', 'workspace_members', 'clinic_users', 'user_settings', 'push_subscriptions']

/**
 * Deletes the person: how they sign in, their profile, their settings and their place in the
 * teams of others. All in one transaction. Their own workspaces have to be deleted before.
 */
export const remove = mutation({
  args: { secret: v.string(), userId: v.string(), dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args): Promise<number> => {
    assertSecret(args.secret)
    const isTheirs = (value: unknown) => value != null && String(value) === args.userId
    const doomed: Array<{ _id: any }> = []
    const rows = async (table: string) => (await ctx.db.query(table as any).collect()) as Array<Record<string, any> & { _id: any }>
    const byIndex = async (table: string, index: string, field: string, value: unknown) =>
      (await ctx.db.query(table as any).withIndex(index as any, (q: any) => q.eq(field, value)).collect()) as Array<{ _id: any }>

    // The app knows migrated people by their previous id, and the others by the one of Convex.
    for (const user of (await rows('users')).filter((row) => isTheirs(row.legacyId ?? row._id))) {
      doomed.push(user)
      for (const session of await byIndex('authSessions', 'userId', 'userId', user._id)) {
        doomed.push(session, ...(await byIndex('authRefreshTokens', 'sessionId', 'sessionId', session._id)))
      }
      for (const account of await byIndex('authAccounts', 'userIdAndProvider', 'userId', user._id)) {
        doomed.push(
          account,
          ...(await byIndex('authVerificationCodes', 'accountId', 'accountId', account._id)),
          ...(await byIndex('authRateLimits', 'identifier', 'identifier', account._id))
        )
      }
    }
    for (const table of ['auth_password_credentials', 'auth_password_reset_tokens']) {
      doomed.push(...(await rows(table)).filter((row) => isTheirs(row.supabaseUserId)))
    }
    for (const table of PERSONAL_TABLES) doomed.push(...(await rows(table)).filter((row) => isTheirs(row.user_id)))
    doomed.push(...(await byIndex('supabase_auth_users', 'by_legacyId', 'legacyId', args.userId)))

    if (!args.dryRun) for (const { _id } of doomed) await ctx.db.delete(_id)
    return doomed.length
  },
})
