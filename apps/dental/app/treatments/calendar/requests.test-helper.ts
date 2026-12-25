import { createElement, useSyncExternalStore } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import type { PendingRequest, RequestCheck } from '@/lib/calendar/pending-request'

/** 2026-12-24 at noon in the clinic */
const NOW = new Date('2026-12-24T18:00:00Z')

export const TEXTS = 'treatments.calendar.requests'

export const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status })

export const request = (
  id: string,
  requested_date: string,
  requested_time: string,
  changes: Partial<PendingRequest> = {}
): PendingRequest => ({
  id,
  status: 'pending',
  patient_name: `Rosa${id} Meza`,
  patient_phone: '55 1234 5678',
  patient_email: 'rosa@ejemplo.test',
  patient_notes: 'Me duele una muela',
  requested_date,
  requested_time,
  minutes: 45,
  service_name: 'Limpieza',
  price_cents: 60000,
  current_price_cents: null,
  created_at: '2026-12-20T18:00:00Z',
  is_over: false,
  ...changes,
})

export const appointment = (id: string, treatment_date: string, treatment_time: string) => ({
  id,
  treatment_date,
  treatment_time,
  minutes: 30,
  status: 'pending',
  price_cents: 50000,
  patient: { id: `p-${id}`, first_name: `Ana${id}`, last_name: 'Prueba' },
  service: { id: 's1', name: 'Resina' },
})

export const check = (changes: Partial<RequestCheck> = {}) =>
  json({ data: { status: 'pending', conflicts: [], patients: [], costs_missing: false, ...changes } })

interface Answered {
  id: string
  action: string
  patient_id?: string | null
}

/** What the clinic has and how the server answers. Each test changes only what it is about */
const freshServer = () => ({
  requests: [request('1', '2026-12-28', '10:00')],
  treatments: [] as ReturnType<typeof appointment>[],
  permissions: { workspaceRole: 'owner', clinicRole: null, permissions: {} } as object,
  answerList: async () => json({ data: server.requests }),
  answerCheck: async () => check(),
  answerChange: async ({ id, action }: Answered) => {
    const taken = server.requests.find((row) => row.id === id)!
    server.requests = server.requests.filter((row) => row.id !== id)
    if (action === 'confirm') {
      server.treatments = [...server.treatments, appointment(id, taken.requested_date, taken.requested_time)]
    }
    return json({ data: {} })
  },
  /** The answers that were sent */
  sent: [] as Answered[],
  /** What was read */
  asked: [] as string[],
})

export let server = freshServer()

const answer = async (address: string, init?: RequestInit) => {
  const { pathname, searchParams } = new URL(address, 'http://localhost')
  if (pathname === '/api/permissions/my') return json(server.permissions)
  if (init?.method === 'PATCH') {
    const answered = { id: pathname.split('/').pop()!, ...JSON.parse(String(init.body)) }
    server.sent.push(answered)
    return server.answerChange(answered)
  }
  server.asked.push(pathname)
  if (pathname === '/api/bookings') return server.answerList()
  if (pathname.startsWith('/api/bookings/')) return server.answerCheck()
  const [from, to] = [searchParams.get('date_from')!, searchParams.get('date_to')!]
  return json({ data: server.treatments.filter(({ treatment_date }) => treatment_date >= from && treatment_date <= to) })
}

const listeners = new Set<() => void>()
const replaceState = window.history.replaceState.bind(window.history)
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The address as Next.js gives it, for vi.mock('next/navigation') */
export const fakeNavigation = {
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
}

export const goTo = (query: string) => {
  replaceState(null, '', `/treatments/calendar${query}`)
  listeners.forEach((listener) => listener())
}

export function startServer() {
  server = freshServer()
  vi.stubEnv('TZ', 'America/Mexico_City')
  vi.useFakeTimers({ now: NOW })
  vi.stubGlobal('fetch', vi.fn(answer))
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  window.history.replaceState = (...args) => {
    replaceState(...args)
    listeners.forEach((listener) => listener())
  }
}

export function stopServer() {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
}

export const settle = (ms = 600) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

export const open = async (query = '') => {
  // After the mocks of the test that uses this
  const { default: TreatmentsCalendarPage } = await import('./page')
  goTo(query)
  render(createElement(TreatmentsCalendarPage))
  await settle()
}

export const press = async (name: string | RegExp, area: HTMLElement = document.body) => {
  fireEvent.click(within(area).getAllByRole('button', { name })[0])
  await settle()
}

export const openWindow = async (name = /10:00 ?Rosa1/) => {
  await press(name)
  return screen.getByRole('dialog')
}
