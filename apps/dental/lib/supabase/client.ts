import { closeSession } from '@/lib/auth/close-session'
import { createBrowserClient } from '@/lib/supabase/browser-client'

const AUTH_SYNC_METHODS = new Set([
  'exchangeCodeForSession',
  'setSession',
  'signInWithOtp',
  'signInWithPassword',
  'signUp',
  'updateUser',
  'verifyOtp',
])

export function createClient() {
  // Written like this, the build knows that the other branch is never taken and leaves its code out.
  if (process.env.NEXT_PUBLIC_AUTH_BACKEND === 'convex') {
    return createConvexOnlyBrowserClient() as any
  } else {
    return createSupabaseClient()
  }
}

function createSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase environment variables')
  }

  const client = createBrowserClient(
    supabaseUrl,
    supabaseAnonKey
  )

  return createBrowserAuthSyncClient(client as any, getClientAuthBackend())
}

/** Answers what Convex knows. The rest fails with an error, so no screen says that it was done. */
function createConvexOnlyBrowserClient() {
  const missing = async () => ({ data: null, error: new Error('Supabase auth is disabled in Convex auth mode') })

  return {
    from: disabledQuery,
    auth: {
      signInWithPassword: missing,
      signInWithOtp: missing,
      signUp: missing,
      // Only this session can be closed from here. The ones of other devices cannot.
      signOut: async (options?: { scope?: string }) => {
        if (options?.scope === 'others') return missing()
        await closeSession()
        return { error: null }
      },
      resetPasswordForEmail: missing,
      exchangeCodeForSession: missing,
      setSession: missing,
      updateUser: missing,
      getUser: async () => {
        const { user, error } = await getCurrentUserFromServer()
        return { data: { user }, error }
      },
      getSession: async () => {
        const { user, error } = await getCurrentUserFromServer()
        return { data: { session: user ? sessionFor(user) : null }, error }
      },
      resend: missing,
      verifyOtp: missing,
    },
  }
}

/** A query that fails with an error instead of breaking the screen, whatever is chained to it. */
function disabledQuery(): any {
  const answer = Promise.resolve({ data: null, error: new Error('Supabase is disabled in Convex mode') })
  return new Proxy({}, {
    get: (_, prop) => (prop === 'then' ? answer.then.bind(answer) : disabledQuery),
  })
}

/** The shape that the screens expect. The tokens stay in cookies that the browser cannot read. */
function sessionFor(user: any) {
  return { access_token: '', refresh_token: '', expires_in: 0, token_type: 'bearer', user }
}

function createBrowserAuthSyncClient(client: any, authBackend: 'supabase' | 'dual') {
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === 'auth') {
        return wrapBrowserAuth(Reflect.get(target, prop, receiver), authBackend)
      }

      const value = Reflect.get(target, prop, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

function wrapBrowserAuth(auth: any, authBackend: 'supabase' | 'dual') {
  if (!auth || typeof auth !== 'object') return auth

  return new Proxy(auth, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      if (typeof value !== 'function') return value

      if ((prop === 'getUser' || prop === 'getSession') && authBackend !== 'supabase') {
        return async (...args: unknown[]) => {
          if (args.length > 0) return value.apply(target, args)

          const currentUser = await getCurrentUserFromServer()
          if (currentUser.user) {
            if (prop === 'getUser') {
              return { data: { user: currentUser.user }, error: null }
            }
            return { data: { session: sessionFor(currentUser.user) }, error: null }
          }

          return value.apply(target, args)
        }
      }

      if (AUTH_SYNC_METHODS.has(String(prop))) {
        return async (...args: unknown[]) => {
          const result = await value.apply(target, args)
          if (!result?.error) {
            void syncCurrentUserToConvex()
          }
          return result
        }
      }

      return value.bind(target)
    },
  })
}

function getClientAuthBackend() {
  return process.env.NEXT_PUBLIC_AUTH_BACKEND === 'dual' ? 'dual' : 'supabase'
}

async function getCurrentUserFromServer(): Promise<{ user: any; error: Error | null }> {
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'include',
      cache: 'no-store',
    })
    if (response.ok) {
      const payload = await response.json()
      return { user: payload?.user ?? null, error: null }
    }
    return { user: null, error: new Error('Auth session missing') }
  } catch (error) {
    return {
      user: null,
      error: error instanceof Error ? error : new Error('Failed to resolve current user'),
    }
  }
}

async function syncCurrentUserToConvex() {
  try {
    await fetch('/api/auth/convex-sync-user', { method: 'POST' })
  } catch (error) {
    console.error('[supabase client] Convex user sync failed', error)
  }
}
