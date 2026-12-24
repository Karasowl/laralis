// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'

// The library only loads inside Next.js. This is what it does for a person without a session.
type Gate = (request: NextRequest, context: { convexAuth: { isAuthenticated: () => Promise<boolean> } }) => unknown
vi.mock('@convex-dev/auth/nextjs/server', () => ({
  convexAuthNextjsMiddleware: (gate: Gate) => (request: NextRequest) =>
    gate(request, { convexAuth: { isAuthenticated: async () => false } }),
  nextjsMiddlewareRedirect: (request: NextRequest, route: string) => NextResponse.redirect(new URL(route, request.url)),
}))

const open = async (path: string) => {
  const { default: middleware } = await import('./middleware')
  const answer = await middleware(new NextRequest(`https://app.test${path}`), {} as NextFetchEvent)
  return answer?.headers.get('location') ?? null
}

describe.each(['convex', 'dual'])('a page opened without a session, with AUTH_BACKEND=%s', (backend) => {
  beforeEach(() => {
    vi.stubEnv('AUTH_BACKEND', backend)
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('asks to sign in and remembers the page the person wanted', async () => {
    expect(await open('/expenses')).toBe('https://app.test/auth/login?redirectTo=%2Fexpenses')
  })

  it('leaves the pages that anyone can open', async () => {
    expect(await open('/auth/login?redirectTo=%2Fexpenses')).toBeNull()
    expect(await open('/privacy')).toBeNull()
  })
})
