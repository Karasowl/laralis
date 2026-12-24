import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createBrowserClient: vi.fn(),
  getUser: vi.fn(),
  getSession: vi.fn(),
}))

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: mocks.createBrowserClient,
}))

import { createClient } from './client'

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'qa@example.test' }

describe('browser auth resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.example.test')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key')
    vi.stubEnv('NEXT_PUBLIC_AUTH_BACKEND', 'dual')
    mocks.createBrowserClient.mockReturnValue({
      auth: {
        getUser: mocks.getUser,
        getSession: mocks.getSession,
      },
    })
    vi.stubGlobal('fetch', vi.fn())
  })

  it('returns the server-resolved Convex user in dual mode without browser Supabase auth', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ user: USER }), { status: 200 }))

    await expect(createClient().auth.getUser()).resolves.toEqual({
      data: { user: USER },
      error: null,
    })
    expect(mocks.getUser).not.toHaveBeenCalled()
  })

  it('returns a compatible session without browser Supabase auth when Convex is valid', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ user: USER }), { status: 200 }))

    const result = await createClient().auth.getSession()

    expect(result.data.session?.user).toEqual(USER)
    expect(mocks.getSession).not.toHaveBeenCalled()
  })

  it('uses the browser Supabase fallback in dual mode when the server has no Convex identity', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }))
    mocks.getUser.mockResolvedValue({ data: { user: USER }, error: null })

    await expect(createClient().auth.getUser()).resolves.toEqual({
      data: { user: USER },
      error: null,
    })
    expect(mocks.getUser).toHaveBeenCalledOnce()
  })

  it('keeps pure Supabase mode free of the Convex server probe', async () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_BACKEND', 'supabase')
    mocks.getUser.mockResolvedValue({ data: { user: USER }, error: null })

    await expect(createClient().auth.getUser()).resolves.toEqual({
      data: { user: USER },
      error: null,
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.getUser).toHaveBeenCalledOnce()
  })

  describe('in Convex mode', () => {
    const answer = (body: unknown, status = 200) =>
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(body), { status }))

    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_AUTH_BACKEND', 'convex')
    })

    it('knows who is signed in without Supabase', async () => {
      answer({ user: USER })
      expect((await createClient().auth.getUser()).data.user).toEqual(USER)

      answer({ user: USER })
      expect((await createClient().auth.getSession()).data.session?.user).toEqual(USER)

      answer({ user: null }, 401)
      expect((await createClient().auth.getUser()).data.user).toBeNull()
      expect(mocks.createBrowserClient).not.toHaveBeenCalled()
    })

    it('closes the session of this device, and says that it cannot close the others', async () => {
      answer({ ok: true })
      expect((await createClient().auth.signOut()).error).toBeNull()
      // First the library, the only one that can clear its cookies outside of localhost.
      expect(vi.mocked(fetch).mock.calls).toEqual([
        ['/api/auth', { method: 'POST', body: JSON.stringify({ action: 'auth:signOut', args: {} }) }],
        ['/api/auth/convex-logout', { method: 'POST' }],
      ])

      vi.mocked(fetch).mockClear()
      expect((await createClient().auth.signOut({ scope: 'others' })).error).toBeInstanceOf(Error)
      expect(fetch).not.toHaveBeenCalled()
    })

    it('answers a query with an error, so the screen can go on without it', async () => {
      const answer = await createClient().from('workspaces').select('id').eq('owner_id', USER.id).limit(1)
      expect(answer).toEqual({ data: null, error: expect.any(Error) })
    })

    it('does not say that the profile was saved when nothing saves it', async () => {
      expect((await createClient().auth.updateUser({ data: { first_name: 'Ana' } })).error).toBeInstanceOf(Error)
    })
  })
})
