import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match'
import { compileNonPath, matchHas } from 'next/dist/shared/lib/router/utils/prepare-destination'
import { afterEach, describe, expect, it, vi } from 'vitest'

const inner = vi.hoisted(() => {
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one of each test goes underneath
  globalThis.fetch = (...args) => inner.fetch(...args)
  return inner
})
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('sonner', () => ({ toast: {} }))

import { usePatients } from '@/hooks/use-patients'
import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, FakeApi, forgetAll, sessionFor } from '@/lib/api/fake-api.test-helper'
import nextConfig from './next.config.mjs'

const NORTH = '0b5a8f0e-6a5e-4c1b-9f43-1d2f7c9e0a11'
const SOUTH = '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'

/** What the browser asks for together with a page, decided with the functions of Next.js itself. */
async function askedWith(path: string, headers: Record<string, string> = {}) {
  const request = {
    headers: {
      'user-agent': `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`,
      'sec-fetch-dest': 'document',
      cookie: `clinicId=${NORTH}`,
      ...headers,
    },
  } as unknown as Parameters<typeof matchHas>[0]
  let link = ''
  for (const rule of (await nextConfig.headers?.()) ?? []) {
    const inPath = getPathMatch(rule.source, { strict: true, removeUnnamedParams: true })(path)
    const inRequest = matchHas(request, {}, rule.has, rule.missing)
    const value = rule.headers.find(({ key }) => key === 'Link')?.value
    // When several rules say the same header, the last one stays
    if (inPath && inRequest && value) link = compileNonPath(value, { ...inPath, ...inRequest })
  }
  return Array.from(link.matchAll(/<([^>]+)>/g), ([, url]) => url)
}

describe('what the browser asks for together with a page', () => {
  afterEach(() => {
    cleanup()
    forgetAll()
  })

  it.each([['the clinic of before', NORTH], ['the clinic just opened', SOUTH]])(
    'brings the patients of %s with the same address as the screen, so they travel once',
    async (_name, clinicId) => {
      const [north] = sessionFor('north').clinics
      const session = { ...sessionFor('north'), clinics: [NORTH, SOUTH].map((id) => ({ ...north, id })) }
      const api = new FakeApi()
        .on(SESSION_URL, { body: { ...session, access: { ...session.access, clinicId } } })
        .on('/api/patients', { body: { data: [{ id: 'p1', first_name: 'Ana' }] } })
      inner.fetch = api.fetch as typeof fetch
      document.cookie = `clinicId=${clinicId}; path=/`

      const { result } = renderHook(() => usePatients(), { wrapper: AppProviders })
      await waitFor(() => expect(result.current.patients).toHaveLength(1))

      const lists = api.requests.filter((url) => url.startsWith('/api/patients'))
      expect(lists).toHaveLength(1)
      const asked = await askedWith('/patients', { cookie: `theme=dark; clinicId=${clinicId}` })
      expect(asked).toEqual([SESSION_URL, ...lists])
    }
  )

  it.each(['', 'clinicId=', 'clinicId=undefined', `selectedClinicId=${NORTH}`])(
    'leaves the patients to the screen when the browser does not say the clinic (%s)',
    async (cookie) => expect(await askedWith('/patients', { cookie })).toEqual([SESSION_URL])
  )

  it.each([
    ['Samsung Internet', `${ANDROID} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`, true],
    ['Safari', `${IPHONE} Version/26.1 Mobile/15E148 Safari/604.1`, false],
    ['Chrome on an iPhone', `${IPHONE} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`, false],
    ['Firefox', 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0', false],
  ])('brings the patients early in %s only if they travel once there', async (_name, browser, once) => {
    expect(await askedWith('/patients', { 'user-agent': browser })).toHaveLength(once ? 2 : 1)
  })

  it('brings only the session for the other screens, and nothing where nobody has signed in yet', async () => {
    for (const path of ['/', '/treatments', '/services', `/patients/${NORTH}`]) {
      expect(await askedWith(path)).toEqual([SESSION_URL])
    }
    for (const path of ['/auth/login', '/book/norte', '/api/patients']) expect(await askedWith(path)).toEqual([])
  })

  it('brings nothing when the app changes of screen by itself', async () => {
    expect(await askedWith('/patients', { 'sec-fetch-dest': 'empty' })).toEqual([])
  })
})
