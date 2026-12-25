/** Which pages can be opened without a session, and which ones only make sense without one. */

const PUBLIC_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/convex-reset-password',
  '/auth/callback',
  '/auth/logout',
  '/auth/verify-email',
  '/terms',
  '/privacy',
  '/book', // Public booking pages
  '/invite', // The person who is invited may not have an account yet
]

const ENTRY_PATHS = ['/auth/login', '/auth/register', '/auth/forgot-password']

const isUnder = (pathname: string, prefixes: string[]) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

export const isPublicPath = (pathname: string) => isUnder(pathname, PUBLIC_PATHS)

/** The screens to enter the app. Someone who is already in goes to the panel instead. */
export const isEntryPath = (pathname: string) => isUnder(pathname, ENTRY_PATHS)
