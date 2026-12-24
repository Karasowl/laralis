import { describe, expect, it } from 'vitest'
import { isEntryPath, isPublicPath } from './route-access'

describe('pages without a session', () => {
  it('protects every screen of the app', () => {
    for (const path of ['/', '/patients', '/treatments/calendar', '/settings/team', '/setup', '/onboarding', '/booking']) {
      expect(isPublicPath(path), path).toBe(false)
    }
  })

  it('lets anyone enter, read the terms, book and see their invitation', () => {
    const open = ['/auth/login', '/auth/verify-email', '/terms', '/privacy', '/book/clinica', '/invite/abc123']
    for (const path of open) expect(isPublicPath(path), path).toBe(true)
  })

  it('takes someone who is already in only out of the screens to enter', () => {
    for (const path of ['/auth/login', '/auth/register', '/auth/forgot-password']) {
      expect(isEntryPath(path), path).toBe(true)
    }
    const allowed = ['/invite/abc123', '/terms', '/privacy', '/book/clinica', '/auth/logout', '/auth/convex-reset-password']
    for (const path of allowed) expect(isEntryPath(path), path).toBe(false)
  })
})
