/** What the screen tests of the booking page share: a pretend server and the moves of a person */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, vi } from 'vitest'
import PublicBookingPage from './[slug]/page'

export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ slug: 'clinica-demo' }),
  useSearchParams: () => new URLSearchParams(),
}))

const open = { start: '09:00', end: '17:00' }
export const clinic = {
  id: 'clinic-1',
  name: 'Clínica Demo',
  slug: 'clinica-demo',
  phone: '55 0000 0000',
  address: null,
  booking_config: {
    enabled: true,
    require_phone: true,
    require_notes: false,
    max_advance_days: 30,
    min_advance_hours: 2,
    slot_duration_minutes: 30,
    buffer_minutes: 0,
    working_hours: { monday: open, tuesday: open, wednesday: open, thursday: open, friday: open, saturday: null, sunday: null },
    welcome_message: null,
    confirmation_message: null,
  },
  services: [
    { id: 'service-1', name: 'Limpieza', description: null, price_cents: 80000, duration_minutes: 30, category: null },
    { id: 'service-2', name: 'Resina', description: null, price_cents: 120000, duration_minutes: 60, category: null },
  ],
}

export type Reply = { status?: number; body?: unknown } | 'offline'
type Handler = (url: URL, init?: RequestInit) => Reply | Promise<Reply>

export const slots = (...times: string[]): Reply => ({ body: { data: { slots: times.map((time) => ({ time, available: true })) } } })
export const clinicWith = (config: object): Reply => ({ body: { data: { ...clinic, booking_config: { ...clinic.booking_config, ...config } } } })
export const saved = (id: string): Reply => ({ status: 201, body: { data: { id } } })

const usualServer = () => ({
  onClinic: (() => clinicWith({})) as Handler,
  onTimes: (() => slots('09:00', '09:30')) as Handler,
  onBook: (() => saved('booking-1')) as Handler,
  /** Days whose times were asked for */
  asked: [] as string[],
  /** Requests that went out */
  sent: [] as Array<Record<string, unknown>>,
})

/** Each test changes the answers it needs */
export const server = usualServer()

beforeEach(() => {
  // Wednesday at 10:15 in the clinic. Only the date is fake, so the promises keep running
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T16:15:00Z'))
  vi.stubGlobal('scrollTo', vi.fn())
  Element.prototype.scrollIntoView = vi.fn()
  router.push.mockClear()
  router.replace.mockClear()
  Object.assign(server, usualServer())

  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost')
    let reply: Reply
    if (url.pathname.startsWith('/api/public/clinic/')) reply = await server.onClinic(url, init)
    else if (url.pathname === '/api/public/availability') {
      server.asked.push(url.searchParams.get('date') ?? '')
      reply = await server.onTimes(url, init)
    } else {
      server.sent.push(JSON.parse(String(init?.body)))
      reply = await server.onBook(url, init)
    }
    if (reply === 'offline') throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200 })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

export const day = (date: string) =>
  screen.getAllByTestId<HTMLButtonElement>('public-booking-date').find((button) => button.dataset.date === date)!
export const timeButton = (time: string) =>
  screen.getAllByTestId<HTMLButtonElement>('public-booking-time-slot').find((button) => button.dataset.time === time)!
export const times = () => screen.queryAllByTestId('public-booking-time-slot').map((button) => button.dataset.time)
export const field = (name: string) => screen.getByTestId<HTMLInputElement>(`public-booking-${name}`)
export const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

export const openPage = () => render(<PublicBookingPage />)

export async function openCalendar(service = 0) {
  openPage()
  fireEvent.click((await screen.findAllByTestId('public-booking-service-card'))[service])
  await screen.findAllByTestId('public-booking-date')
}

export async function pickTime(date = '2026-12-28', time = '09:00') {
  fireEvent.click(day(date))
  await waitFor(() => expect(times()).toContain(time))
  fireEvent.click(timeButton(time))
  await screen.findByTestId('public-booking-name')
}

export function fillForm() {
  type('name', 'Ana Prueba')
  type('phone', '55 0000 0001')
  type('notes', 'Me duele una muela')
}
