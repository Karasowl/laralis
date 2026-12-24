'use client'

import { useState, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { useAuthActions } from '@convex-dev/auth/react'
import { authErrorKey, type AuthStep } from '@/components/auth/auth-errors'
import { safeRedirect, withRedirect } from '@/components/auth/safe-redirect'

// Build-time constant (NEXT_PUBLIC_* is inlined). When the Convex Auth provider is
// mounted (convex/dual modes), useAuthActions is safe to call; in supabase mode the
// provider is absent so the hook must NOT be invoked. The constant never changes at
// runtime for a deployment, so the conditional hook call has a stable order.
const CONVEX_AUTH_MOUNTED =
  process.env.NEXT_PUBLIC_AUTH_BACKEND === 'convex' ||
  process.env.NEXT_PUBLIC_AUTH_BACKEND === 'dual'

interface AuthCredentials {
  email: string
  password: string
}

interface LoginCredentials extends AuthCredentials {
  /** Thirty days signed in. Without it, the session ends when the browser closes. */
  remember?: boolean
}

interface RegisterCredentials extends AuthCredentials {
  confirmPassword?: string
  firstName?: string
  lastName?: string
}

interface AuthState {
  loading: boolean
  error: string | null
}

interface UseAuthReturn extends AuthState {
  login: (credentials: LoginCredentials) => Promise<boolean>
  register: (credentials: RegisterCredentials) => Promise<boolean>
  /** False when the session is still open, and the person was told. */
  logout: () => Promise<boolean>
  resetPassword: (email: string) => Promise<boolean>
  // Convex Auth OTP steps (no-op fallback on the supabase backend).
  verifyEmailCode: (email: string, code: string) => Promise<boolean>
  confirmPasswordReset: (email: string, code: string, newPassword: string) => Promise<boolean>
  clearError: () => void
}

export function useAuth(): UseAuthReturn {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const t = useTranslations('auth')
  const supabase = useMemo(() => createClient(), [])
  // eslint-disable-next-line react-hooks/rules-of-hooks -- CONVEX_AUTH_MOUNTED is a build constant (stable order per deployment)
  const convexAuthActions = CONVEX_AUTH_MOUNTED ? useAuthActions() : null

  const persistLocalePreference = useCallback((preferredLocale?: string | null) => {
    if (!preferredLocale) return
    try {
      document.cookie = `locale=${preferredLocale}; path=/; max-age=${60 * 60 * 24 * 365}`
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('preferred-locale', preferredLocale)
      }
    } catch (error) {
      console.error('[useAuth] Failed to persist locale', error)
    }
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  // The technical reason goes to the console. The person gets a message they can use.
  const explain = useCallback((step: AuthStep, reason: unknown) => {
    console.error(`[useAuth] ${step} failed`, reason)
    const message = t(authErrorKey(step, reason))
    setError(message)
    return message
  }, [t])

  const login = useCallback(async (credentials: LoginCredentials): Promise<boolean> => {
    setLoading(true)
    setError(null)
    // The button keeps waiting until the next page is there, or it would look like nothing happened
    let leaving = false
    let refusal: unknown

    try {
      const authBackend = getAuthBackend()

      // In dual mode, both Convex Auth and the HMAC credential bridge are tried
      // before the legacy Supabase fallback. A migrated user therefore never waits
      // for Supabase just to discover an already valid Convex credential.
      if (authBackend !== 'supabase' && convexAuthActions) {
        try {
          const { result: { signingIn }, email } = await withEitherSpelling(credentials.email, (email) =>
            convexAuthActions.signIn('password', {
              email,
              password: credentials.password,
              flow: 'signIn',
              remember: credentials.remember === true,
            }))
          leaving = true
          // The password is right but the account is not confirmed: a new code was just sent
          if (!signingIn) router.push(verifyEmailPage(email))
          else openApp()
          return true
        } catch (err) {
          if (authBackend === 'convex') {
            explain('signIn', err)
            return false
          }
          refusal = err
        }
      }

      if (authBackend !== 'supabase') {
        leaving = await loginWithConvexCredentials(credentials)
        if (leaving) return true
        if (authBackend === 'convex') {
          explain('signIn', 'invalid login credentials')
          return false
        }
      }

      const { error: signInError, data } = await supabase.auth.signInWithPassword({
        email: credentials.email,
        password: credentials.password
      })

      if (signInError || !data.user) {
        explain('signIn', answerThatCounts(refusal, signInError ?? 'no user returned'))
        return false
      }

      const bridged = await bridgeConvexPasswordCredential(credentials)
      if (authBackend === 'dual' && bridged) {
        leaving = await loginWithConvexCredentials(credentials)
        if (leaving) return true
      }

      const preferredLanguage = (data.user.user_metadata as Record<string, any> | null)?.preferred_language as string | undefined
      if (preferredLanguage) {
        persistLocalePreference(preferredLanguage)
      } else if (typeof window !== 'undefined') {
        const storedLocale = window.localStorage.getItem('preferred-locale')
        if (storedLocale) {
          persistLocalePreference(storedLocale)
          try {
            await supabase.auth.updateUser({ data: { preferred_language: storedLocale } })
          } catch (error) {
            console.error('[useAuth] Failed to sync stored locale to user metadata', error)
          }
        }
      }

      leaving = true
      openApp()
      return true
    } catch (err) {
      explain('signIn', err)
      return false
    } finally {
      if (!leaving) setLoading(false)
    }
  }, [supabase, router, persistLocalePreference, convexAuthActions, explain])

  const register = useCallback(async (typed: RegisterCredentials): Promise<boolean> => {
    const credentials = { ...typed, email: typed.email.trim().toLowerCase() }
    setLoading(true)
    setError(null)
    let leaving = false

    try {
      // Validate passwords match
      if (credentials.password !== credentials.confirmPassword) {
        setError(t('passwords_dont_match'))
        return false
      }

      const fullName = `${credentials.firstName || ''} ${credentials.lastName || ''}`.trim()
      const cookieLocale = typeof document !== 'undefined'
        ? document.cookie.split('; ').find(part => part.startsWith('locale='))?.split('=')[1]
        : undefined

      // Convex Auth sign-up: Password.verify=ResendOTP emails a code; go to the
      // verify-email page to enter it (verifyEmailCode below completes the flow).
      if (getAuthBackend() !== 'supabase') {
        if (!convexAuthActions) {
          explain('signUp', 'the sign-in service is not available')
          return false
        }
        try {
          const { signingIn } = await convexAuthActions.signIn('password', {
            email: credentials.email,
            password: credentials.password,
            name: fullName,
            flow: 'signUp',
          })
          if (cookieLocale) persistLocalePreference(cookieLocale)
          leaving = true
          if (signingIn) openApp()
          else router.push(verifyEmailPage(credentials.email))
          return true
        } catch (err) {
          explain('signUp', err)
          return false
        }
      }

      const { error: signUpError, data } = await supabase.auth.signUp({
        email: credentials.email,
        password: credentials.password,
        options: {
          data: {
            first_name: credentials.firstName,
            last_name: credentials.lastName,
            full_name: fullName,
            preferred_language: cookieLocale
          },
          // IMPORTANT: Tell Supabase where to redirect after email confirmation
          emailRedirectTo: `${window.location.origin}/auth/callback`
        }
      })

      const existingAccount = data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0
      if (signUpError || existingAccount || !data.user) {
        explain('signUp', signUpError ?? (existingAccount ? 'user already exists' : 'no user returned'))
        return false
      }

      // Don't show toast here, the verify-email page will show all the info
      // toast.success(t('register_success'))

      const preferredLanguage = cookieLocale || (data.user?.user_metadata as Record<string, any> | null)?.preferred_language
      if (preferredLanguage && data.session) {
        persistLocalePreference(preferredLanguage)
        try {
          await supabase.auth.updateUser({ data: { preferred_language: preferredLanguage } })
        } catch (error) {
          console.error('[useAuth] Failed to persist preferred language after registration', error)
        }
      } else if (preferredLanguage) {
        persistLocalePreference(preferredLanguage)
      }

      leaving = true
      if (data.session) openApp()
      else router.push(verifyEmailPage(credentials.email))

      return true
    } catch (err) {
      explain('signUp', err)
      return false
    } finally {
      if (!leaving) setLoading(false)
    }
  }, [supabase, router, t, persistLocalePreference, convexAuthActions, explain])

  const logout = useCallback(async (): Promise<boolean> => {
    setLoading(true)

    try {
      if (convexAuthActions) {
        await convexAuthActions.signOut().catch(() => null)
      }
      if (getAuthBackend() !== 'supabase') {
        const closed = await fetch('/api/auth/convex-logout', { method: 'POST' })
        if (!closed.ok) throw new Error('the session is still open')
        clearSupabaseBrowserCookies()
        // Without waiting, because the page is already changing. It is also what tells the other tabs.
        forgetPerson()
        // On a shared computer, "signed out" has to be true
        const account = await fetch('/api/auth/me', { cache: 'no-store' })
        if (account.ok) throw new Error('the session is still open')
      } else {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
        forgetPerson()
      }
      // A full load, so nothing of the person stays in memory: the assistant, the lists, the clinic
      window.location.assign('/auth/login')
      return true
    } catch (err) {
      toast.error(explain('signOut', err))
      setLoading(false)
      return false
    }
  }, [supabase, convexAuthActions, explain])

  const resetPassword = useCallback(async (email: string): Promise<boolean> => {
    setLoading(true)
    setError(null)
    let refusal: unknown

    try {
      // Convex Auth reset: Password.reset=ResendOTPPasswordReset emails a code; go to
      // the reset page (convex mode) to enter the code + new password.
      const authBackend = getAuthBackend()
      if (authBackend !== 'supabase' && convexAuthActions) {
        try {
          const { email: account } = await withEitherSpelling(email, (candidate) =>
            convexAuthActions.signIn('password', { email: candidate, flow: 'reset' }))
          toast.success(t('reset_email_sent'))
          router.push(`/auth/reset-password?email=${encodeURIComponent(account)}&convex=1`)
          return true
        } catch (err) {
          // Legacy accounts that have not yet been migrated can still use the
          // Supabase reset flow when no Convex credential exists.
          if (authBackend !== 'dual') {
            explain('reset', err)
            return false
          }
          refusal = err
        }
      }

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password`
      })

      if (resetError) {
        explain('reset', answerThatCounts(refusal, resetError))
        return false
      }

      toast.success(t('reset_email_sent'))
      return true
    } catch (err) {
      explain('reset', err)
      return false
    } finally {
      setLoading(false)
    }
  }, [supabase, t, router, convexAuthActions, explain])

  // Convex Auth: the steps that end with the code of an email and leave the person signed in.
  const signInWithCode = useCallback(async (step: AuthStep, params: Record<string, string>): Promise<boolean> => {
    if (!convexAuthActions) {
      explain(step, 'the sign-in service is not available')
      return false
    }
    setLoading(true)
    setError(null)
    try {
      await convexAuthActions.signIn('password', params)
      openApp()
      return true
    } catch (err) {
      explain(step, err)
      setLoading(false)
      return false
    }
  }, [convexAuthActions, explain])

  const verifyEmailCode = useCallback(
    (email: string, code: string) => signInWithCode('verify', { email, code, flow: 'email-verification' }),
    [signInWithCode]
  )

  const confirmPasswordReset = useCallback(
    (email: string, code: string, newPassword: string) =>
      signInWithCode('newPassword', { email, code, newPassword, flow: 'reset-verification' }),
    [signInWithCode]
  )

  return {
    loading,
    error,
    login,
    register,
    logout,
    resetPassword,
    verifyEmailCode,
    confirmPasswordReset,
    clearError
  }
}

async function bridgeConvexPasswordCredential(credentials: AuthCredentials) {
  if (process.env.NEXT_PUBLIC_CONVEX_AUTH_BRIDGE !== '1') return false

  try {
    const response = await fetch('/api/auth/convex-bridge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: credentials.email,
        password: credentials.password,
      }),
    })
    return response.ok
  } catch (error) {
    console.error('[useAuth] Convex auth bridge failed', error)
    return false
  }
}

function clearSupabaseBrowserCookies() {
  if (typeof document === 'undefined') return
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim()
    if (!name?.startsWith('sb-')) continue
    document.cookie = `${name}=; path=/; max-age=0; samesite=lax`
  }
}

function getAuthBackend() {
  const value = process.env.NEXT_PUBLIC_AUTH_BACKEND || 'supabase'
  return value === 'convex' || value === 'dual' ? value : 'supabase'
}

async function loginWithConvexCredentials(credentials: LoginCredentials) {
  const response = await fetch('/api/auth/convex-login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: credentials.email,
      password: credentials.password,
      remember: credentials.remember === true,
    }),
  }).catch(() => null)

  if (!response?.ok) return false
  openApp()
  return true
}

/**
 * Accounts are saved in lowercase and a phone likes to start with a capital letter. An account that
 * was saved with capitals still has to work, so what the person typed goes first.
 */
async function withEitherSpelling<T>(typed: string, attempt: (email: string) => Promise<T>) {
  const email = typed.trim()
  try {
    return { result: await attempt(email), email }
  } catch (error) {
    const lowercase = email.toLowerCase()
    if (lowercase === email) throw error
    return { result: await attempt(lowercase), email: lowercase }
  }
}

/** In dual mode Supabase answers last. When it cannot be reached, what Convex said is the reason. */
const answerThatCounts = (convex: unknown, supabase: unknown) =>
  convex && authErrorKey('signIn', supabase) === 'errors.networkError' ? convex : supabase

const wantedPage = () => new URLSearchParams(window.location.search).get('redirectTo')

const verifyEmailPage = (email: string) =>
  withRedirect(`/auth/verify-email?email=${encodeURIComponent(email)}`, wantedPage())

/** The session travels in cookies, so the next page has to come from the server and not from memory. */
function openApp() {
  window.location.assign(safeRedirect(wantedPage()))
}

// What belongs to the device and not to the person who was signed in
const DEVICE_PREFERENCES = ['laralis-theme', 'preferred-locale', 'sidebar-collapsed', 'lara-sidebar-collapsed']

function forgetPerson() {
  try {
    const kept = DEVICE_PREFERENCES.map((key) => [key, localStorage.getItem(key)] as const)
    localStorage.clear()
    sessionStorage.clear()
    kept.forEach(([key, value]) => { if (value !== null) localStorage.setItem(key, value) })
  } catch {
    // Without storage there is nothing to forget
  }
}
