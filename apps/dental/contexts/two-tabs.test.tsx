import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { mutate } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const t = (key: string) => key
  const notices = { error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }
  const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { t, notices, router, inner }
})
vi.mock('next-intl', () => ({ useTranslations: () => mocks.t }))
vi.mock('sonner', () => ({ toast: mocks.notices }))
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, usePathname: () => '/' }))

import { usePermissions } from '@/hooks/use-permissions'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, CLINICS, FakeApi, forgetAll, sessionFor } from '@/lib/api/fake-api.test-helper'
import { useWorkspace } from './workspace-context'

const wrapper = AppProviders
let api: FakeApi
let clinics: typeof CLINICS
let userId: string | undefined

const activeCookie = () => document.cookie.match(/clinicId=([^;]+)/)?.[1] ?? null
const cookieGoesTo = (clinicId: string) => void (document.cookie = `clinicId=${clinicId}; path=/`)
/** Only one of them can have the focus. */
const useThisTab = (isUsed: boolean) => vi.spyOn(document, 'hasFocus').mockReturnValue(isUsed)
const useEverything = () => ({ ...useWorkspace(), permissions: usePermissions() })
const aMoment = (ms = 80) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))))

async function openInNorth() {
  cookieGoesTo('north')
  const view = renderHook(useEverything, { wrapper })
  await waitFor(() => expect(view.result.current.currentClinic?.id).toBe('north'))
  return view
}
function loadAgain() {
  cleanup()
  void mutate(() => true, undefined, { revalidate: true })
  return renderHook(useEverything, { wrapper })
}
function otherTabTakesTheCookie() {
  cookieGoesTo('south')
  localStorage.setItem('selectedClinicId', 'south')
  window.dispatchEvent(new StorageEvent('storage', { key: 'selectedClinicId', newValue: 'south' }))
}

beforeEach(() => {
  clinics = CLINICS
  userId = undefined
  api = new FakeApi().on('/api/clinics', { body: {} }).on('/api/expenses', ({ clinicId }) => ({ body: `expenses of ${clinicId}` }))
  // The page asks for the session before its scripts run, so only the address can say which clinic it is for.
  api.on(SESSION_URL, ({ url }) => {
    const wanted = url.searchParams.get('clinicId') ?? activeCookie()
    const open = clinics.find(({ id }) => id === wanted) ?? clinics[0]
    const session = sessionFor(open.id)
    return { body: { ...session, user: { ...session.user, id: userId ?? session.user.id }, clinics } }
  })
  mocks.inner.fetch = api.fetch as typeof fetch
})

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  forgetAll()
})

describe('a tab in one clinic while the cookie has the one of another tab', () => {
  it.each([true, false])('loads and saves in the clinic that it shows (in use: %s)', async (isUsed) => {
    useThisTab(isUsed)
    await openInNorth()

    cookieGoesTo('south')
    const answers = [await fetch('/api/expenses'), await fetch('/api/expenses', { method: 'POST', body: '{}' })]
    expect(await Promise.all(answers.map((answer) => answer.json()))).toEqual(['expenses of north', 'expenses of north'])
  })

  it('says its clinic also while the cookie agrees, because it can change on the way', async () => {
    await openInNorth()
    await fetch('/api/expenses')
    expect(new Headers(api.fetch.mock.lastCall?.[1]?.headers).get('x-clinic-id')).toBe('north')
  })

  it.each([true, false])('comes back in its clinic when it loads again (in use: %s)', async (isUsed) => {
    useThisTab(isUsed)
    await openInNorth()
    cookieGoesTo('south')

    const { result } = loadAgain()
    await waitFor(() => expect(result.current.currentClinic).toBeTruthy())
    expect(result.current.currentClinic?.id).toBe('north')
    await waitFor(() => expect(result.current.permissions.can('patients.delete')).toBe(true))
  })

  it.each([
    ['after saving', () => fetch('/api/expenses', { method: 'POST', body: '{}' })],
    ['when the connection is back', async () => window.dispatchEvent(new Event('online'))],
  ])('stays in its clinic %s', async (_, refresh) => {
    useThisTab(true)
    const { result } = await openInNorth()
    cookieGoesTo('south')

    const asked = api.count(SESSION_URL)
    await act(async () => void (await refresh()))
    await waitFor(() => expect(api.count(SESSION_URL)).toBeGreaterThan(asked))
    await aMoment()
    expect(result.current.currentClinic?.id).toBe('north')
    expect(result.current.permissions.can('patients.delete')).toBe(true)
    expect(api.count('POST /api/clinics')).toBe(0)
  })
})

describe('a clinic that the person can no longer enter while it is on screen', () => {
  let page = { reload: vi.fn(), replace: vi.fn() }
  beforeEach(() => {
    page = { reload: vi.fn(), replace: vi.fn() }
    vi.stubGlobal('location', { ...window.location, origin: window.location.origin, pathname: '/patients/eva', ...page })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.querySelectorAll('[role=dialog]').forEach((window) => window.remove())
  })
  const openWindow = () => document.body.insertAdjacentHTML('beforeend', '<div role="dialog"><input value="Eva"></div>')
  const loseNorth = async (refresh: () => Promise<void>) => {
    clinics = [CLINICS[1]]
    await act(refresh)
    await aMoment()
  }

  it.each([
    ['in a window', openWindow],
    ['in the page', () => void renderHook(() => useUnsavedWork(true))],
  ])('never passes to another one with what they are writing %s', async (_, write) => {
    const { result } = await openInNorth()
    write()
    await loseNorth(result.current.refreshClinics)

    const answer = await fetch('/api/expenses', { method: 'POST', body: '{}' })
    expect(await answer.json()).toBe('expenses of north')
    expect(result.current.currentClinic?.id).toBe('north')
    expect(page.replace).not.toHaveBeenCalled()
  })

  it('loads the page from the start in the one that opens, and until then names its own', async () => {
    const { result } = await openInNorth()
    await loseNorth(result.current.refreshClinics)
    expect(page.replace).toHaveBeenCalledWith('/patients')
    // Deleting a workspace clears it, and without it the server opens the initial setup instead of the page.
    expect(document.cookie).toContain('workspaceId=w')
    expect([result.current.currentClinic?.id, sessionStorage.getItem('selectedClinicId')]).toEqual(['north', 'north'])

    window.dispatchEvent(new Event('pagehide'))
    expect(sessionStorage.getItem('selectedClinicId')).toBe('south')
    const { result: opened } = loadAgain()
    await waitFor(() => expect(opened.current.currentClinic?.id).toBe('south'))
  })

  it('leaves nothing on screen when somebody else signed in', async () => {
    const { result } = await openInNorth()
    openWindow()
    userId = 'somebody else'
    await loseNorth(result.current.refreshClinics)
    expect(page.reload).toHaveBeenCalled()
  })

  it('opens another one when the page is only loading', async () => {
    await openInNorth()
    clinics = [CLINICS[1]]
    const { result } = loadAgain()
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('south'))
    expect(sessionStorage.getItem('selectedClinicId')).toBe('south')
    expect(page.replace).not.toHaveBeenCalled()
  })
})

describe('a clinic that the server opens for something done in this tab', () => {
  const DRAFT = '/api/workspaces/w2/lifecycle'
  const ask = (path: string, body: object) => fetch(path, { method: 'POST', body: JSON.stringify(body) })
  const opens = (path: string, status = 200) =>
    api.on(`POST ${path}`, () => {
      if (status === 200) cookieGoesTo('south')
      return { status, body: path === '/api/clinics' ? { message: 'ok' } : { success: true, clinic: { id: 'south' } } }
    })

  it.each([
    ['choosing it from another screen', '/api/clinics', { clinicId: 'south' }],
    ['creating a workspace', '/api/workspaces', { workspaceName: 'Otro' }],
    ['going on with a setup', DRAFT, { action: 'resume_setup' }],
  ])('is the one of the tab after %s', async (_, path, body) => {
    opens(path)
    const { result } = await openInNorth()
    await act(async () => {
      await ask(path, body)
      await result.current.refreshWorkspaces()
    })
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('south'))
    expect(loadAgain().result.current).toMatchObject({ loading: true })
    expect(sessionStorage.getItem('selectedClinicId')).toBe('south')
  })

  it('is not the one of the tab when the server refused, or when the person chose another meanwhile', async () => {
    opens(DRAFT, 500)
    const { result } = await openInNorth()
    await act(async () => void (await ask(DRAFT, { action: 'resume_setup' })))
    expect(sessionStorage.getItem('selectedClinicId')).toBe('north')

    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    api.on(`POST ${DRAFT}`, () => {
      sessionStorage.setItem('selectedClinicId', 'north')
      return { body: { clinic: { id: 'south' } } }
    })
    await act(async () => void (await ask(DRAFT, { action: 'resume_setup' })))
    expect(sessionStorage.getItem('selectedClinicId')).toBe('north')
  })
})

describe('the cookie', () => {
  it('stays with the tab in use, so what is opened from it is of its clinic', async () => {
    const focus = useThisTab(false)
    await openInNorth()
    otherTabTakesTheCookie()
    expect(activeCookie()).toBe('south')

    focus.mockReturnValue(true)
    otherTabTakesTheCookie()
    expect(activeCookie()).toBe('north')
  })

  it('is not taken by a tab that loads behind', async () => {
    useThisTab(false)
    await openInNorth()
    otherTabTakesTheCookie()

    const { result } = loadAgain()
    await waitFor(() => expect(result.current.currentClinic?.id).toBe('north'))
    await aMoment()
    expect(activeCookie()).toBe('south')
  })
})
