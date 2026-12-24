import type { ReactNode } from 'react'
import { mutate } from 'swr'
import { vi } from 'vitest'
import { SwrProvider } from '@/components/providers/swr-provider'
import { WorkspaceProvider } from '@/contexts/workspace-context'
import { TAB_CLINIC_HEADER } from '@/lib/tab-clinic'

/**
 * An /api that lives in memory, for the tests of the shared hooks.
 *
 * It answers by path, and like the real one it takes the clinic from the cookie when a request does not
 * name it, nor the tab that sends it. Import it before the hooks, so the provider watches the requests of
 * the test.
 */

export type Answer = { status?: number; body?: unknown } | Error
type Handler = (request: { url: URL; method: string; body: any; clinicId: string | null }) => Answer | Promise<Answer>

export class FakeApi {
  readonly requests: string[] = []
  private readonly handlers = new Map<string, Handler>()

  on(path: string, handler: Handler | Answer) {
    this.handlers.set(path, typeof handler === 'function' ? handler : () => handler)
    return this
  }

  /** How many times an address was asked for since the last call. */
  count(path: string) {
    return this.requests.filter((request) => request === path || request.startsWith(`${path}?`)).length
  }

  readonly fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const method = init?.method ?? 'GET'
    this.requests.push(`${method === 'GET' ? '' : `${method} `}${url.pathname}${url.search}`)
    const cookie = document.cookie.match(/clinicId=([^;]+)/)?.[1] ?? null
    const tab = new Headers(init?.headers).get(TAB_CLINIC_HEADER)
    const handler = this.handlers.get(`${method} ${url.pathname}`) ?? this.handlers.get(url.pathname)
    const answer = handler
      ? await handler({
          url,
          method,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
          clinicId: url.searchParams.get('clinicId') ?? tab ?? cookie,
        })
      : { status: 404, body: { error: `Nothing at ${url.pathname}` } }
    if (answer instanceof Error) throw answer
    return new Response(JSON.stringify(answer.body ?? null), { status: answer.status ?? 200 })
  })
}

export const CLINICS = [
  { id: 'north', workspace_id: 'w', name: 'Clínica Norte', is_active: true, currency: 'MXN' },
  { id: 'south', workspace_id: 'w', name: 'Clínica Sur', is_active: true, currency: 'USD' },
]

/** A person who owns the north clinic and assists in the south one. */
export function sessionFor(clinicId: string | null) {
  const active = CLINICS.find((clinic) => clinic.id === clinicId) ?? CLINICS[0]
  return {
    user: { id: 'u', email: 'qa@example.test', user_metadata: {} },
    workspaces: [
      { id: 'w', name: 'Consultorio', slug: 'consultorio', status: 'active', onboarding_completed: true, onboarding_step: 3 },
    ],
    clinics: CLINICS,
    access: {
      clinicId: active.id,
      workspaceId: 'w',
      workspaceRole: active.id === 'north' ? 'owner' : 'editor',
      clinicRole: null,
      permissions: { 'patients.view': true, 'patients.delete': active.id === 'north' },
    },
  }
}

/** Leaves the browser as in a new tab. The components have to be unmounted before. */
export function forgetAll() {
  void mutate(() => true, undefined, { revalidate: true })
  localStorage.clear()
  sessionStorage.clear()
  for (const name of ['clinicId', 'workspaceId']) document.cookie = `${name}=; path=/; max-age=0`
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <SwrProvider>
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </SwrProvider>
  )
}
