import type { NextResponse } from 'next/server'
import { CONVEX_SESSION_COOKIE_NAME } from '@/lib/auth/convex-session'
import { REMEMBER_COOKIE_NAME } from '@/lib/auth/remember-session'

const CONVEX_AUTH_COOKIES = ['__convexAuthJWT', '__convexAuthRefreshToken', '__convexAuthOAuthVerifier']

/** Signs this browser out: its session and the clinic it was showing. */
export function clearSessionCookies<T extends NextResponse>(response: T): T {
  const names = [
    CONVEX_SESSION_COOKIE_NAME,
    REMEMBER_COOKIE_NAME,
    ...CONVEX_AUTH_COOKIES,
    ...CONVEX_AUTH_COOKIES.map((name) => `__Host-${name}`),
    'workspaceId',
    'clinicId',
  ]
  for (const name of names) {
    // The browser ignores any change to a __Host- cookie that does not say Secure.
    response.cookies.set(name, '', { path: '/', maxAge: 0, secure: name.startsWith('__Host-') })
  }
  return response
}
