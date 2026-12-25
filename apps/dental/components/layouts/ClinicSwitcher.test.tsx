import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const texts = new Map<string, (key: string, values?: Record<string, unknown>) => string>()
  const useTranslations = (part = '') => {
    const t = texts.get(part) ?? ((key, values) => [part && `${part}.`, key, values?.name && ` ${values.name}`].filter(Boolean).join(''))
    texts.set(part, t)
    return t
  }
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { useTranslations, inner, error: vi.fn(), router: { push: vi.fn(), replace: vi.fn() }, place: { pathname: '/expenses' } }
})
vi.mock('next-intl', () => ({ useTranslations: mocks.useTranslations }))
vi.mock('sonner', () => ({ toast: { error: mocks.error, success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, usePathname: () => mocks.place.pathname }))

import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, FakeApi, forgetAll, sessionFor } from '@/lib/api/fake-api.test-helper'
import { ContextIndicator } from './ContextIndicator'

let api: FakeApi
let session: ReturnType<typeof sessionFor>
/** Loads a page of the app anew. */
const load = vi.fn()

function Note({ text }: { text: string }) {
  useUnsavedWork(text !== '')
  return null
}

const open = async (pathname = '/expenses', note = '') => {
  mocks.place.pathname = pathname
  vi.stubGlobal('location', { origin: 'http://localhost', href: `http://localhost${pathname}`, pathname, search: '', replace: load })
  render(<AppProviders><Note text={note} /><ContextIndicator /></AppProviders>)
  await waitFor(() => expect(screen.getByTestId('current-clinic-name').textContent).toBe('Clínica Norte'))
}
const button = () => screen.getByRole('button', { name: 'navigation.changeClinic Clínica Norte' })
const press = (key: string) => act(async () => void fireEvent.keyDown(document.activeElement!, { key }))
/** As with a keyboard: the button has the focus and the list opens with Enter. */
const openList = async () => {
  button().focus()
  await press('Enter')
  return screen.findByRole('menu')
}
const choose = async (name: string) => {
  await openList()
  await act(async () => void fireEvent.click(screen.getByRole('menuitemradio', { name })))
}
const changes = () => api.requests.filter((request) => request === 'POST /api/clinics').length

beforeEach(() => {
  window.PointerEvent ??= MouseEvent as typeof PointerEvent
  document.cookie = 'clinicId=north; path=/'
  session = sessionFor('north')
  api = new FakeApi().on(SESSION_URL, () => ({ body: session })).on('/api/clinics', { body: {} })
  mocks.inner.fetch = api.fetch as typeof fetch
  load.mockReset()
  mocks.error.mockReset()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  forgetAll()
})

describe('the clinic in the header', () => {
  it('never begins with the name of the clinic of another tab', async () => {
    localStorage.setItem('selectedClinicName', 'Clínica Norte')
    api.on(SESSION_URL, () => new Promise<never>(() => {}))
    const nameOnScreen = async () => {
      render(<AppProviders><ContextIndicator /></AppProviders>)
      await act(async () => {})
      const name = screen.getByTestId('current-clinic-name').textContent
      cleanup()
      return name
    }
    expect(await nameOnScreen()).toBe('Clínica Norte')

    sessionStorage.setItem('selectedClinicId', 'south')
    expect(await nameOnScreen()).toBe('-')
  })

  it('shows the list with the chosen one marked, and changes to another with the keyboard', async () => {
    await open()
    const list = await openList()
    expect(within(list).getAllByRole('menuitemradio').map((item) => [item.textContent, item.getAttribute('aria-checked')]))
      .toEqual([['Clínica Norte', 'true'], ['Clínica Sur', 'false']])

    act(() => screen.getByRole('menuitemradio', { name: 'Clínica Sur' }).focus())
    await press('Enter')

    // The screens keep what they loaded, so the page is loaded again and not only the data
    await waitFor(() => expect(load).toHaveBeenCalledWith('/expenses'))
    // The list does not leave its entry, or going back would load the same page again
    expect(window.history.state?.__openLayers).toBeUndefined()
    expect(api.fetch.mock.calls.find(([path]) => path === '/api/clinics')?.[1]?.body).toBe('{"clinicId":"south"}')
    expect(document.cookie).toContain('clinicId=south')
    // The header of the next page already says where they are going
    expect(localStorage.getItem('selectedClinicName')).toBe('Clínica Sur')
    // They look at another app until it loads, and come back
    act(() => void window.dispatchEvent(new Event('focus')))
    expect(document.cookie).toContain('clinicId=south')
    // Nothing can be saved meanwhile from the screen of the other clinic
    expect(screen.getByRole('dialog', { name: 'navigation.openingClinic Clínica Sur' })).toBeTruthy()
  })

  it('stays as it is with Escape, and when they choose the same one', async () => {
    await open()
    await openList()
    await press('Escape')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    await choose('Clínica Norte')
    expect(changes()).toBe(0)
    expect(load).not.toHaveBeenCalled()
  })

  it('is only a name for who has one clinic', async () => {
    session = { ...session, clinics: session.clinics.slice(0, 1) }
    await open()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByTestId('current-clinic-name').closest('a')).toBeNull()
  })

  it('also offers the clinics of their other workspaces, except those that are not finished', async () => {
    const other = (id: string, onboarding_completed: boolean) =>
      ({ ...session.workspaces[0], id, name: `Grupo ${id}`, onboarding_completed, status: onboarding_completed ? 'active' : 'draft' })
    const clinic = (id: string, workspace_id: string) => ({ ...session.clinics[0], id, workspace_id, name: `Clínica ${id}` })
    session = {
      ...session,
      workspaces: [...session.workspaces, other('dos', true), other('tres', false)],
      clinics: [session.clinics[0], clinic('ajena', 'dos'), clinic('a medias', 'tres')],
    }
    await open()
    const list = await openList()
    const groups = within(list).getAllByRole('group', { name: /./ })
    expect(groups.map((group) => group.textContent)).toEqual(['ConsultorioClínica Norte', 'Grupo dosClínica ajena'])
  })

  it('leaves the record of a patient, who is not in the other clinic', async () => {
    await open('/patients/1234')
    await choose('Clínica Sur')
    await waitFor(() => expect(load).toHaveBeenCalledWith('/patients'))
  })

  it('asks before losing something that is not saved', async () => {
    await open('/expenses', 'half a note')
    await choose('Clínica Sur')
    await screen.findByRole('alertdialog', { name: 'navigation.leaveUnsaved.title' })
    fireEvent.click(screen.getByRole('button', { name: 'navigation.leaveUnsaved.keep' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(changes()).toBe(0)

    await choose('Clínica Sur')
    fireEvent.click(await screen.findByRole('button', { name: 'navigation.leaveUnsaved.confirm' }))
    await waitFor(() => expect(load).toHaveBeenCalledWith('/expenses'))
  })

  it('waits while the session renews, or the browser would ask whether to leave', async () => {
    let isRenewing = true
    const hold = (event: Event) => void (isRenewing && event.preventDefault())
    window.addEventListener('beforeunload', hold)
    await open()
    await choose('Clínica Sur')
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    expect(changes()).toBe(1)
    expect(load).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'navigation.openingClinic Clínica Sur' })).toBeTruthy()

    isRenewing = false
    await waitFor(() => expect(load).toHaveBeenCalledWith('/expenses'))
    window.removeEventListener('beforeunload', hold)
  })

  it.each([
    ['there is no connection', new TypeError('Failed to fetch'), 'settings.places.errors.open'],
    ['they cannot enter any more', { status: 403 }, 'settings.places.errors.notAllowed'],
  ])('stays in the clinic, and says so, when %s', async (_reason, answer, message) => {
    api.on('/api/clinics', answer)
    await open()
    await choose('Clínica Sur')
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(message))
    expect(load).not.toHaveBeenCalled()
    expect(document.cookie).toContain('clinicId=north')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('current-clinic-name').textContent).toBe('Clínica Norte')
  })
})
