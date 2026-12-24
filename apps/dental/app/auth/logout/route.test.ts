import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined, getAll: () => [] }) }))

describe('GET /auth/logout', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('deletes the session cookies in a way the browser accepts', async () => {
    vi.stubEnv('AUTH_BACKEND', 'convex')

    const response = await GET(new NextRequest('https://clinica.test/auth/logout'))
    const cookies = response.headers.getSetCookie()

    expect(response.headers.get('location')).toBe('https://clinica.test/auth/login')
    for (const name of ['__Host-__convexAuthJWT', '__Host-__convexAuthRefreshToken']) {
      const cookie = cookies.find((line) => line.startsWith(`${name}=;`))
      expect(cookie, name).toMatch(/Path=\//i)
      expect(cookie, name).toMatch(/Secure/i)
      expect(cookie, name).toMatch(/Max-Age=0/i)
    }
    expect(cookies.find((line) => line.startsWith('laralis_remember=;'))).toMatch(/Expires=Thu, 01 Jan 1970/i)
  })
})
