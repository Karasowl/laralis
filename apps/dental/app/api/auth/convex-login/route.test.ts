// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CONVEX_SESSION_COOKIE_NAME, verifyConvexSessionToken } from '@/lib/auth/convex-session'
import { hashPasswordForBridge } from '@/lib/auth/password-bridge'

const credentialByEmail = vi.hoisted(() => vi.fn())
vi.mock('@/lib/convex/server', () => ({
  getConvexHttpClient: () => ({ query: credentialByEmail }),
  getConvexAuthContext: async () => ({ defaultWorkspace: { id: 'w' }, defaultClinic: { id: 'c' } }),
}))
vi.mock('@/lib/security/account', () => ({ canTryPreviousPassword: async () => true }))

import { POST } from './route'

const SECRET = 'session-secret'
const signIn = async (body: object) => {
  const answer = await POST(new NextRequest('https://app.test/api/auth/convex-login', { method: 'POST', body: JSON.stringify(body) }))
  const session = answer.headers.getSetCookie().find((line) => line.startsWith(`${CONVEX_SESSION_COOKIE_NAME}=`))
  return { status: answer.status, session, token: session?.match(/=([^;]*)/)?.[1] }
}

describe('POST /api/auth/convex-login', () => {
  beforeAll(async () => {
    credentialByEmail.mockResolvedValue({ supabaseUserId: 'u', email: 'ana@clinica.test', ...(await hashPasswordForBridge('Secreta123')) })
  })
  beforeEach(() => {
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'bridge-secret')
    vi.stubEnv('CONVEX_AUTH_SESSION_SECRET', SECRET)
  })

  const person = { email: 'ana@clinica.test', password: 'Secreta123' }

  it('lasts thirty days for who asks to be remembered', async () => {
    const { status, session } = await signIn({ ...person, remember: true })
    expect(status).toBe(200)
    expect(session).toMatch(/Max-Age=2592000/)
  })

  it.each([{ remember: false }, {}])('ends with the browser for everybody else: %o', async (choice) => {
    const { session, token } = await signIn({ ...person, ...choice })
    expect(session).toMatch(/HttpOnly/i)
    expect(session).not.toMatch(/Max-Age|Expires/i)
    expect(await verifyConvexSessionToken(token, SECRET)).toMatchObject({ sub: 'u', endsWithBrowser: true })
  })

  it('does not open with another password', async () => {
    expect(await signIn({ ...person, password: 'otra', remember: true })).toMatchObject({ status: 401, session: undefined })
  })
})
