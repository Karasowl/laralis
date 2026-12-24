import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { inner, t: (key: string) => key }
})
vi.mock('next-intl', () => ({ useTranslations: () => mocks.t }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/patients',
}))

import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, FakeApi, forgetAll, sessionFor, type Answer } from '@/lib/api/fake-api.test-helper'
import { useWorkspace } from './workspace-context'

const LOGOUT_URL = '/api/auth/convex-logout'
let assign: ReturnType<typeof vi.fn>

/** What every menu asks for when the person signs out. */
async function signOut(answer: Answer) {
  mocks.inner.fetch = new FakeApi().on(SESSION_URL, { body: sessionFor('north') }).on(LOGOUT_URL, answer).fetch as typeof fetch
  const { result } = renderHook(useWorkspace, { wrapper: AppProviders })
  await waitFor(() => expect(result.current.user).not.toBeNull())
  await act(async () => void (await fetch(LOGOUT_URL, { method: 'POST' })))
  return result
}

beforeEach(() => {
  assign = vi.fn()
  vi.stubGlobal('location', { origin: window.location.origin, assign })
})

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
  forgetAll()
})

describe('signing out', () => {
  it('stays on the screen when it could not be done, because the session is still open', async () => {
    const result = await signOut({ status: 500, body: { error: 'boom' } })
    expect(result.current.user).not.toBeNull()
    expect(assign).not.toHaveBeenCalled()
  })

  it('does not leave the page of this person for who signs in next', async () => {
    const result = await signOut({ body: { ok: true } })
    expect(result.current.user).toBeNull()
    expect(assign).toHaveBeenCalledWith('/auth/login')
  })
})
