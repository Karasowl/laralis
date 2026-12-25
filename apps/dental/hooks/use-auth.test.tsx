import { act, renderHook } from '@testing-library/react'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  convexSignIn: vi.fn(),
  convexSignOut: vi.fn(),
  routerPush: vi.fn(),
  routerRefresh: vi.fn(),
  supabaseSignIn: vi.fn(),
  supabaseSignUp: vi.fn(),
  supabaseResetPassword: vi.fn(),
  supabaseSignOut: vi.fn(),
  supabaseUpdateUser: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({
    signIn: mocks.convexSignIn,
    signOut: mocks.convexSignOut,
  }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mocks.supabaseSignIn,
      signUp: mocks.supabaseSignUp,
      resetPasswordForEmail: mocks.supabaseResetPassword,
      signOut: mocks.supabaseSignOut,
      updateUser: mocks.supabaseUpdateUser,
    },
  }),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.routerPush,
    refresh: mocks.routerRefresh,
  }),
}))

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}))

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}))

let useAuth: typeof import('./use-auth').useAuth

const assign = vi.fn()
const signedOut = () => new Response(null, { status: 401 })

describe('useAuth in dual mode', () => {
  beforeAll(async () => {
    vi.stubEnv('NEXT_PUBLIC_AUTH_BACKEND', 'dual')
    vi.stubEnv('NEXT_PUBLIC_CONVEX_AUTH_BRIDGE', '0')
    ;({ useAuth } = await import('./use-auth'))
  })

  afterAll(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn())
    vi.stubGlobal('location', { search: '', assign })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.clear()
    mocks.convexSignIn.mockResolvedValue({ signingIn: true })
    mocks.convexSignOut.mockResolvedValue(undefined)
  })

  it('registers through Convex without creating a Supabase account', async () => {
    mocks.convexSignIn.mockResolvedValueOnce({ signingIn: false })
    const { result } = renderHook(() => useAuth())

    let succeeded = false
    await act(async () => {
      succeeded = await result.current.register({
        email: ' Codex.QA@example.test',
        password: 'correct-horse',
        confirmPassword: 'correct-horse',
        firstName: 'Codex',
        lastName: 'QA',
      })
    })

    expect(succeeded).toBe(true)
    expect(mocks.convexSignIn).toHaveBeenCalledWith('password', expect.objectContaining({
      email: 'codex.qa@example.test',
      flow: 'signUp',
    }))
    expect(mocks.supabaseSignUp).not.toHaveBeenCalled()
    expect(mocks.routerPush).toHaveBeenCalledWith('/auth/verify-email?email=codex.qa%40example.test')
  })

  it('logs a migrated user in through Convex without Supabase', async () => {
    const { result } = renderHook(() => useAuth())

    let succeeded = false
    await act(async () => {
      succeeded = await result.current.login({
        email: 'migrated@example.test',
        password: 'correct-horse',
      })
    })

    expect(succeeded).toBe(true)
    expect(mocks.convexSignIn).toHaveBeenCalledWith('password', expect.objectContaining({ flow: 'signIn' }))
    expect(mocks.supabaseSignIn).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(assign).toHaveBeenCalledWith('/')
    expect(result.current.loading).toBe(true)
  })

  it.each([true, false])('tells both ways to sign in that remember is %s', async (remember) => {
    mocks.convexSignIn.mockRejectedValueOnce(new Error('No Convex credential'))
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 200 }))
    const { result } = renderHook(() => useAuth())

    await act(async () => void (await result.current.login({ email: 'ana@example.test', password: 'correct-horse', remember })))

    expect(mocks.convexSignIn).toHaveBeenCalledWith('password', expect.objectContaining({ flow: 'signIn', remember }))
    const [path, request] = vi.mocked(fetch).mock.calls[0]
    expect(path).toBe('/api/auth/convex-login')
    expect(JSON.parse(String(request?.body))).toMatchObject({ email: 'ana@example.test', remember })
  })

  it('opens the page the person wanted, but never one of another site', async () => {
    const { result } = renderHook(() => useAuth())
    const signIn = () => act(async () => { await result.current.login({ email: 'ana@example.test', password: 'correct-horse' }) })

    vi.stubGlobal('location', { search: '?redirectTo=%2Finvite%2Fabc', assign })
    await signIn()
    expect(assign).toHaveBeenLastCalledWith('/invite/abc')

    vi.stubGlobal('location', { search: '?redirectTo=https%3A%2F%2Fmalo.test', assign })
    await signIn()
    expect(assign).toHaveBeenLastCalledWith('/')
  })

  it('asks for the code when the account is not confirmed yet', async () => {
    mocks.convexSignIn.mockResolvedValueOnce({ signingIn: false })
    const { result } = renderHook(() => useAuth())

    await act(async () => { await result.current.login({ email: 'nueva@example.test', password: 'correct-horse' }) })

    expect(mocks.routerPush).toHaveBeenCalledWith('/auth/verify-email?email=nueva%40example.test')
    expect(assign).not.toHaveBeenCalled()
  })

  it('finds an account saved in lowercase when the phone wrote a capital letter', async () => {
    mocks.convexSignIn.mockRejectedValueOnce(new Error('InvalidAccountId'))
    const { result } = renderHook(() => useAuth())

    let succeeded = false
    await act(async () => { succeeded = await result.current.login({ email: 'Ana@Example.test ', password: 'correct-horse' }) })

    expect(succeeded).toBe(true)
    expect(mocks.convexSignIn.mock.calls.map(([, params]) => params.email)).toEqual(['Ana@Example.test', 'ana@example.test'])
  })

  it('starts password reset in Convex without Supabase', async () => {
    const { result } = renderHook(() => useAuth())

    let succeeded = false
    await act(async () => {
      succeeded = await result.current.resetPassword('migrated@example.test')
    })

    expect(succeeded).toBe(true)
    expect(mocks.convexSignIn).toHaveBeenCalledWith('password', {
      email: 'migrated@example.test',
      flow: 'reset',
    })
    expect(mocks.supabaseResetPassword).not.toHaveBeenCalled()
    expect(mocks.routerPush).toHaveBeenCalledWith(expect.stringContaining('convex=1'))
  })

  it('keeps the Supabase fallback for a legacy login with no Convex credential', async () => {
    mocks.convexSignIn.mockRejectedValueOnce(new Error('No Convex credential'))
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Invalid credentials' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    }))
    mocks.supabaseSignIn.mockResolvedValueOnce({
      data: {
        user: { user_metadata: {} },
      },
      error: null,
    })
    const { result } = renderHook(() => useAuth())

    let succeeded = false
    await act(async () => {
      succeeded = await result.current.login({
        email: 'legacy@example.test',
        password: 'correct-horse',
      })
    })

    expect(succeeded).toBe(true)
    expect(fetch).toHaveBeenCalledWith('/api/auth/convex-login', expect.objectContaining({ method: 'POST' }))
    expect(mocks.supabaseSignIn).toHaveBeenCalledOnce()
  })

  describe('when Supabase cannot be reached', () => {
    const unreachable = { data: { user: null }, error: new Error('Failed to fetch') }

    it.each([
      ['the password', new Error('[Request ID: 69aaa5e7ad8e42fa] Server Error'), 'errors.signInError'],
      ['the connection, when there is none', new TypeError('No hay conexión con el servidor.'), 'errors.networkError'],
    ])('talks about %s', async (_what, reason, message) => {
      mocks.convexSignIn.mockRejectedValueOnce(reason)
      vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 401 }))
      mocks.supabaseSignIn.mockResolvedValueOnce(unreachable)
      const { result } = renderHook(() => useAuth())
      await act(async () => void (await result.current.login({ email: 'ana@example.test', password: 'equivocada' })))
      expect(result.current.error).toBe(message)
    })

    it('does not blame the connection for the code that could not be sent', async () => {
      mocks.convexSignIn.mockRejectedValueOnce(new Error('[Request ID: 69aaa5e7ad8e42fa] Server Error'))
      mocks.supabaseResetPassword.mockResolvedValueOnce(unreachable)
      const { result } = renderHook(() => useAuth())
      await act(async () => void (await result.current.resetPassword('nadie@example.test')))
      expect(result.current.error).toBe('errors.resetError')
    })
  })

  it('logs out Convex sessions without waiting for Supabase', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(signedOut())
    localStorage.setItem('selectedClinicName', 'Clínica de otra persona')
    localStorage.setItem('laralis-theme', 'light')
    const { result } = renderHook(() => useAuth())

    let left = false
    await act(async () => { left = await result.current.logout() })

    expect(left).toBe(true)
    expect(mocks.convexSignOut).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledWith('/api/auth/convex-logout', { method: 'POST' })
    expect(mocks.supabaseSignOut).not.toHaveBeenCalled()
    expect(assign).toHaveBeenCalledWith('/auth/login')
    expect(localStorage.getItem('selectedClinicName')).toBeNull()
    expect(localStorage.getItem('laralis-theme')).toBe('light')
  })

  it('forgets the person as soon as the session is closed, because the page is already changing', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 })).mockReturnValueOnce(new Promise(() => {}))
    localStorage.setItem('selectedClinicName', 'Clínica de otra persona')
    const { result } = renderHook(() => useAuth())
    await act(async () => void result.current.logout())
    expect(localStorage.getItem('selectedClinicName')).toBeNull()
  })

  it.each([
    ['there is no connection', () => Promise.reject(new TypeError('Failed to fetch')), 'errors.networkError'],
    ['the server refuses to close it', () => Promise.resolve(new Response('Too many requests', { status: 429 })), 'errors.signOutError'],
    ['the server still knows the session', () => Promise.resolve(new Response('{}', { status: 200 })), 'errors.signOutError'],
  ])('does not say the session is closed when %s', async (_reason, answer, message) => {
    vi.mocked(fetch).mockImplementation(answer)
    const { result } = renderHook(() => useAuth())

    let left = true
    await act(async () => { left = await result.current.logout() })

    expect(left).toBe(false)
    expect(assign).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith(message)
  })
})
