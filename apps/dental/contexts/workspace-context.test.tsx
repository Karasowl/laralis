import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { mutate } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const t = (key: string) => key
  const notices = { error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }
  const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }
  const place = { pathname: '/' }
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { t, notices, router, place, inner }
})
vi.mock('next-intl', () => ({ useTranslations: () => mocks.t }))
vi.mock('sonner', () => ({ toast: mocks.notices }))
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, usePathname: () => mocks.place.pathname }))

import { useApi } from '@/hooks/use-api'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'
import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, CLINICS, FakeApi, forgetAll, sessionFor, type Answer } from '@/lib/api/fake-api.test-helper'
import { useWorkspace } from './workspace-context'

const wrapper = AppProviders
let api: FakeApi
/** The session that the server answers. Each test can change it. */
let session: (clinicId: string | null) => Answer

const activeCookie = () => document.cookie.match(/clinicId=([^;]+)/)?.[1]
const useEverything = () => ({ ...useWorkspace(), permissions: usePermissions(), clinic: useCurrentClinic().clinic })

beforeEach(() => {
  mocks.place.pathname = '/'
  mocks.router.replace.mockReset()
  session = (clinicId) => ({ body: sessionFor(clinicId) })
  api = new FakeApi().on(SESSION_URL, ({ clinicId }) => session(clinicId)).on('/api/clinics', { body: {} })
  mocks.inner.fetch = api.fetch as typeof fetch
  Object.values(mocks.notices).forEach((notice) => notice.mockReset())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  cleanup()
  forgetAll()
})

describe('WorkspaceProvider', () => {
  it('knows everything after one request', async () => {
    document.cookie = 'clinicId=south; path=/'
    const { result } = renderHook(useEverything, { wrapper })
    expect(result.current).toMatchObject({ loading: true, user: null, permissions: { loading: true } })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toMatchObject({
      user: { id: 'u' },
      workspace: { id: 'w' },
      currentClinic: { id: 'south' },
      clinic: { id: 'south', currency: 'USD' },
      permissions: { loading: false, workspaceRole: 'editor', isSuperUser: false },
    })
    expect(result.current.clinics.map((clinic) => clinic.id)).toEqual(['north', 'south'])
    expect(api.requests).toEqual([SESSION_URL])
  })

  it('starts in the clinic that the server uses when the browser had none', async () => {
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('north'))
    expect(activeCookie()).toBe('north')
    expect(result.current.permissions.can('patients.delete')).toBe(true)
  })

  it('changes the clinic for the data, the permissions and the next requests', async () => {
    document.cookie = 'clinicId=north; path=/'
    api.on('/api/patients', ({ clinicId }) => ({ body: `patients of ${clinicId}` }))
    const seen: string[] = []
    const { result } = renderHook(
      () => {
        const everything = useEverything()
        const patients = useApi('/api/patients', { autoFetch: true })
        const canDelete = everything.permissions.can('patients.delete')
        seen.push([everything.currentClinic?.id, patients.data, canDelete].join(', '))
        return { ...everything, patients }
      },
      { wrapper }
    )
    await waitFor(() => expect(result.current.patients.data).toBe('patients of north'))
    await waitFor(() => expect(result.current.permissions.can('patients.delete')).toBe(true))

    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    expect(activeCookie()).toBe('south')
    await waitFor(() => expect(result.current.patients.data).toBe('patients of south'))
    await waitFor(() => expect(result.current.permissions).toMatchObject({ loading: false, workspaceRole: 'editor' }))

    expect(api.requests).toContain('POST /api/clinics')
    const ofSouth = seen.filter((moment) => moment.startsWith('south'))
    expect(ofSouth.filter((moment) => moment.includes('north') || moment.endsWith('true'))).toEqual([])
  })

  it('changes the clinic through the server when the browser cannot change the cookie', async () => {
    document.cookie = 'clinicId=north; path=/'
    // As after the initial setup, when the server leaves the cookie closed to the browser.
    let serverClinic = 'north'
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('')
    session = () => ({ body: sessionFor(serverClinic) })
    api.on('/api/patients', () => ({ body: `patients of ${serverClinic}` }))
    api.on('POST /api/clinics', async ({ body }) => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      serverClinic = body.clinicId
      return { body: {} }
    })
    const { result } = renderHook(
      () => ({ ...useWorkspace(), patients: useApi('/api/patients', { autoFetch: true }) }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.patients.data).toBe('patients of north'))

    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    await waitFor(() => expect(result.current.patients.data).toBe('patients of south'))
    expect(result.current.currentClinic?.id).toBe('south')
    await waitFor(() => expect(result.current.access?.clinicId).toBe('south'))
    vi.restoreAllMocks()
  })

  it('takes the cookie back when its tab is used again', async () => {
    document.cookie = 'clinicId=north; path=/'
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('north'))

    document.cookie = 'clinicId=south; path=/'
    localStorage.setItem('selectedClinicName', 'Clínica Sur')
    act(() => void window.dispatchEvent(new Event('focus')))
    expect([activeCookie(), localStorage.getItem('selectedClinicName')]).toEqual(['north', 'Clínica Norte'])
    expect(result.current.currentClinic?.id).toBe('north')
  })

  describe('with another tab in another clinic', () => {
    /** Only one of them can have the focus. */
    const useThisTab = (isUsed: boolean) => vi.spyOn(document, 'hasFocus').mockReturnValue(isUsed)
    const openInNorth = async () => {
      document.cookie = 'clinicId=north; path=/'
      const view = renderHook(useEverything, { wrapper })
      await waitFor(() => expect(view.result.current.currentClinic?.id).toBe('north'))
      return view
    }
    const otherTabTakesTheCookie = () => {
      document.cookie = 'clinicId=south; path=/'
      localStorage.setItem('selectedClinicId', 'south')
      window.dispatchEvent(new StorageEvent('storage', { key: 'selectedClinicId', newValue: 'south' }))
    }
    afterEach(() => void vi.restoreAllMocks())

    it.each([true, false])('loads and saves in the clinic that it shows (in use: %s)', async (isUsed) => {
      useThisTab(isUsed)
      api.on('/api/expenses', ({ clinicId }) => ({ body: `expenses of ${clinicId}` }))
      await openInNorth()

      document.cookie = 'clinicId=south; path=/'
      const answers = [await fetch('/api/expenses'), await fetch('/api/expenses', { method: 'POST', body: '{}' })]
      expect(await Promise.all(answers.map((answer) => answer.json()))).toEqual(['expenses of north', 'expenses of north'])
      expect(activeCookie()).toBe('south')
    })

    it('comes back in its clinic when it loads again behind the other', async () => {
      await openInNorth()
      cleanup()
      void mutate(() => true, undefined, { revalidate: true })
      document.cookie = 'clinicId=south; path=/'
      useThisTab(false)

      const { result } = renderHook(useEverything, { wrapper })
      await waitFor(() => expect(result.current.currentClinic).toBeTruthy())
      expect(result.current.currentClinic?.id).toBe('north')
    })

    it('keeps the cookie while it is the one in use, so it loads again in its clinic', async () => {
      const focus = useThisTab(false)
      await openInNorth()
      otherTabTakesTheCookie()
      expect(activeCookie()).toBe('south')

      focus.mockReturnValue(true)
      otherTabTakesTheCookie()
      expect(activeCookie()).toBe('north')
    })

    it('goes to the clinic that the server chose for it', async () => {
      useThisTab(true)
      const { result } = await openInNorth()
      // As when the person creates a clinic: the answer brings its cookie
      document.cookie = 'clinicId=south; path=/'
      await act(async () => result.current.refreshClinics())
      await waitFor(() => expect(result.current.currentClinic?.id).toBe('south'))
    })
  })

  it('tells the server about two changes in a row one after another, so the last one stays', async () => {
    const steps: string[] = []
    api.on('POST /api/clinics', async ({ body, clinicId }) => {
      steps.push(`${body.clinicId} with ${clinicId}`)
      await new Promise((resolve) => setTimeout(resolve, body.clinicId === 'south' ? 30 : 1))
      steps.push(`${body.clinicId} done`)
      return { body: {} }
    })
    document.cookie = 'clinicId=north; path=/'
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('north'))

    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    await act(async () => result.current.setCurrentClinic(CLINICS[0]))
    await waitFor(() => expect(steps).toHaveLength(4))
    expect(steps).toEqual(['south with south', 'south done', 'north with north', 'north done'])
    expect([activeCookie(), result.current.currentClinic?.id]).toEqual(['north', 'north'])
  })

  it('does not tell the server about a change that is no longer true', async () => {
    const sent: string[] = []
    api.on('POST /api/clinics', async ({ body, clinicId }) => {
      sent.push(`${body.clinicId} with ${clinicId}`)
      await new Promise((resolve) => setTimeout(resolve, 20))
      return { body: {} }
    })
    document.cookie = 'clinicId=north; path=/'
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('north'))

    // Three in a row: the one in the middle waited, and it is not the one on screen any more.
    for (const clinic of [CLINICS[1], CLINICS[0], CLINICS[1]]) {
      await act(async () => result.current.setCurrentClinic(clinic))
    }
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 60))))
    expect(sent).toEqual(['south with south', 'south with south'])

    // While this change waits for the one before, another tab takes the cookie.
    sent.length = 0
    await act(async () => result.current.setCurrentClinic(CLINICS[0]))
    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    document.cookie = 'clinicId=north; path=/'
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 60))))
    expect(sent).toEqual(['north with north'])
  })

  it('does not take a failure for a person without a workspace', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    session = () => ({ status: 503, body: { error: 'Service unavailable' } })
    const { result } = renderHook(useEverything, { wrapper })
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))

    expect(result.current).toMatchObject({ loading: true, workspaces: [] })
    // Not being able to read the permissions is not the same as having none.
    expect(result.current.permissions).toMatchObject({ loading: false, error: 'connection.server' })
    expect(mocks.router.replace).not.toHaveBeenCalled()

    session = (clinicId) => ({ body: sessionFor(clinicId) })
    await act(async () => result.current.refreshUser())
    expect(result.current).toMatchObject({ loading: false, currentClinic: { id: 'north' } })
    expect(mocks.router.replace).not.toHaveBeenCalled()
  })

  it('takes who has no workspace to create it, and follows it as soon as it exists', async () => {
    session = () => ({ body: { user: { id: 'u' }, workspaces: [], clinics: [], access: null } })
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith('/onboarding'))
    expect(result.current.permissions).toMatchObject({ loading: false })
    expect(result.current.permissions.can('patients.view')).toBe(false)

    const workspace = { id: 'new', name: 'Nuevo', slug: 'nuevo', status: 'draft' as const, onboarding_completed: false, onboarding_step: 1 }
    const clinic = { id: 'first', workspace_id: 'new', name: 'Primera', is_active: true }
    await act(async () => {
      result.current.setWorkspace(workspace)
      result.current.setCurrentClinic(clinic)
    })
    expect(result.current).toMatchObject({ workspace: { id: 'new' }, currentClinic: { id: 'first' } })

    session = () => ({ body: { user: { id: 'u' }, workspaces: [workspace], clinics: [clinic], access: null } })
    await act(async () => result.current.refreshWorkspaces())
    expect(result.current).toMatchObject({ workspaces: [{ id: 'new' }], currentClinic: { id: 'first' } })
  })

  it('has nobody without a session, and asks only once', async () => {
    mocks.place.pathname = '/auth/login'
    session = () => ({ status: 401, body: { error: 'Unauthorized' } })
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toMatchObject({ user: null, workspace: null, currentClinic: null })
    expect(api.requests).toEqual([SESSION_URL])
    expect(mocks.router.replace).not.toHaveBeenCalled()
  })

  it('takes the data off the screen when the session ends in another tab', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { origin: window.location.origin, assign })
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.user).not.toBeNull())

    session = () => ({ status: 401, body: { error: 'Unauthorized' } })
    await act(async () => result.current.refreshUser())
    expect(result.current).toMatchObject({ user: null, currentClinic: null, clinics: [] })
    expect(assign).toHaveBeenCalledWith('/auth/login')
  })

  describe('with a window that the person is filling in', () => {
    let assign: ReturnType<typeof vi.fn>
    let open: HTMLElement
    const start = async () => {
      assign = vi.fn()
      mocks.place.pathname = '/patients'
      vi.stubGlobal('location', { origin: window.location.origin, assign })
      const { result } = renderHook(useEverything, { wrapper })
      await waitFor(() => expect(result.current.user).not.toBeNull())
      open = document.body.appendChild(document.createElement('div'))
      open.setAttribute('role', 'dialog')
      open.append(document.createElement('input'))
      session = () => ({ status: 401, body: { error: 'Unauthorized' } })
      return result
    }
    afterEach(() => open.remove())

    it('keeps the screen when the session expires, until the window closes', async () => {
      const result = await start()
      await act(async () => result.current.refreshUser())
      expect(result.current).toMatchObject({ user: { id: 'u' }, currentClinic: { id: 'north' }, error: null })
      expect(assign).not.toHaveBeenCalled()

      open.remove()
      await act(async () => result.current.refreshUser())
      expect(result.current.user).toBeNull()
      expect(assign).toHaveBeenCalledWith('/auth/login?redirectTo=%2Fpatients')
    })

    it('does not let the auth library load the screen anew when another tab signs in', async () => {
      await start()
      const library = vi.fn()
      window.addEventListener('storage', library)
      window.dispatchEvent(new StorageEvent('storage', { key: '__convexAuthJWT', newValue: 'new' }))
      expect(library).not.toHaveBeenCalled()

      open.remove()
      window.dispatchEvent(new StorageEvent('storage', { key: '__convexAuthJWT', newValue: 'new' }))
      expect(library).toHaveBeenCalledTimes(1)
      window.removeEventListener('storage', library)
    })

    it('also keeps what Lara is about to save, that has no fields', async () => {
      const result = await start()
      open.replaceChildren('Limpieza, María, $1,500.00')
      open.dataset.testid = 'lara-entry-assistant'
      await act(async () => result.current.refreshUser())
      expect(result.current.user).not.toBeNull()
      expect(assign).not.toHaveBeenCalled()
    })

    // The last one, because from here on this tab knows that they signed out.
    it('leaves at once when they signed out in another tab, also when the server fails', async () => {
      const result = await start()
      session = () => ({ status: 503, body: { error: 'boom' } })
      await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: null })))
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'))
      expect(result.current.user).toBeNull()
    })
  })

  it('starts from nothing when somebody else signs in from another tab', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { origin: window.location.origin, reload })
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.user).not.toBeNull())
    await act(async () => result.current.refreshUser())
    expect(reload).not.toHaveBeenCalled()

    session = (clinicId) => ({ body: { ...sessionFor(clinicId), user: { id: 'assistant', user_metadata: {} } } })
    await act(async () => result.current.refreshUser())
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('closes the session here and in Convex, and leaves nothing behind', async () => {
    const place = { origin: window.location.origin, href: '', assign: vi.fn() }
    vi.stubGlobal('location', place)
    api.on('/api/auth', { body: null }).on('/api/auth/convex-logout', { body: { ok: true } })
    const { result } = renderHook(useEverything, { wrapper })
    await waitFor(() => expect(result.current.user).not.toBeNull())
    localStorage.setItem('selectedClinicId', 'north')

    await act(async () => result.current.signOut())
    expect(api.requests.filter((request) => request.includes('/auth'))).toEqual([
      'POST /api/auth',
      'POST /api/auth/convex-logout',
    ])
    expect(localStorage.length).toBe(0)
    expect(place.href).toBe('/auth/login')
  })
})
