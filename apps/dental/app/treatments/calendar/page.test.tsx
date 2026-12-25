import { StrictMode, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TreatmentsCalendarPage from '@/app/treatments/calendar/page'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: (namespace?: string) => (key: string, values?: object) =>
    [namespace, key].filter(Boolean).join('.') + (values ? ` ${Object.values(values).join(' ')}` : ''),
}))

const router = vi.hoisted(() => ({ push: vi.fn(), listeners: new Set<() => void>() }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (listener: () => void) => {
    router.listeners.add(listener)
    return () => router.listeners.delete(listener)
  }
  return {
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
  }
})

const replaceState = window.history.replaceState.bind(window.history)
const openAddress = (query: string) => {
  replaceState(null, '', `/treatments/calendar${query}`)
  router.listeners.forEach((listener) => listener())
}

interface Row { id: string; treatment_date: string; treatment_time?: string | null; [field: string]: unknown }

const row = (id: string, treatment_date: string, treatment_time: string | null, changes: object = {}): Row => ({
  id,
  treatment_date,
  treatment_time,
  minutes: 30,
  duration_minutes: 30,
  status: 'pending',
  price_cents: 50000,
  patient: { id: `p-${id}`, first_name: `Ana${id}`, last_name: 'Prueba' },
  service: { id: 's1', name: 'Limpieza' },
  ...changes,
})

/** Answers like the server: the list of the range that was asked, or of everything */
let rows: Row[]
const answer = (url: string) => {
  const params = new URL(url, 'http://localhost').searchParams
  const from = params.get('date_from') ?? ''
  const to = params.get('date_to') ?? '9999'
  const data = rows.filter(({ treatment_date }) => treatment_date >= from && treatment_date <= to)
  return new Response(JSON.stringify({ data }))
}
const fetchMock = vi.fn(async (url: string) => answer(url))
const askedMonths = () => fetchMock.mock.calls.map(([url]) => new URL(url, 'http://localhost').searchParams.get('date_from'))

let permissions: object
const answerPermissions = async () => new Response(JSON.stringify(permissions))
/** The requests of the public page have their own tests in requests.test.tsx */
const answerRequests = async () => new Response('{"data":[]}')

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50) })
const open = async (query = '') => {
  openAddress(query)
  const view = render(<StrictMode><TreatmentsCalendarPage /></StrictMode>)
  await settle()
  return view
}
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await settle()
}
const editLinks = (id: string) => document.querySelectorAll(`a[href="/treatments?edit=${id}"]`)

beforeEach(() => {
  rows = []
  permissions = { workspaceRole: 'owner', clinicRole: null, permissions: {} }
  vi.stubEnv('TZ', 'America/Mexico_City')
  // 19:30 in Mexico, when London already lives in the next day
  vi.useFakeTimers({ now: new Date('2026-12-24T01:30:00Z') })
  vi.stubGlobal('fetch', (url: string) => {
    if (url === '/api/permissions/my') return answerPermissions()
    return url.startsWith('/api/bookings') ? answerRequests() : fetchMock(url)
  })
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  window.history.replaceState = (...args) => {
    replaceState(...args)
    router.listeners.forEach((listener) => listener())
  }
  fetchMock.mockClear()
  fetchMock.mockImplementation(async (url) => answer(url))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('what it asks for', () => {
  it('asks once for the month on screen, and that is where today is too', async () => {
    await open()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const params = new URL(fetchMock.mock.calls[0][0], 'http://localhost').searchParams
    expect(Object.fromEntries(params)).toEqual({ clinicId: 'c1', date_from: '2026-12-01', date_to: '2026-12-31' })
  })

  it('brings both months of a week that belongs to two, and today apart', async () => {
    rows = [row('1', '2027-01-31', '10:00'), row('2', '2027-02-01', '10:00'), row('3', '2026-12-23', '10:00')]
    await open('?view=week&date=2027-02-03')

    expect(askedMonths().sort()).toEqual(['2026-12-01', '2027-01-01', '2027-02-01'])
    expect([editLinks('1').length, editLinks('2').length, editLinks('3').length].every(Boolean)).toBe(true)
  })

  it('does not let a late answer take the place of the month on screen', async () => {
    rows = [row('jan', '2027-01-15', '10:00'), row('feb', '2027-02-15', '10:00')]
    fetchMock.mockImplementation(async (url) => {
      const isJanuary = url.includes('2027-01-01')
      await new Promise((resolve) => setTimeout(resolve, isJanuary ? 3000 : 10))
      return answer(url)
    })
    await open()
    await press(/next.month/)
    await press(/next.month/)
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })

    expect(editLinks('feb').length).toBeGreaterThan(0)
    expect(editLinks('jan')).toHaveLength(0)
  })

  it('does not show for a moment the old hour of an appointment that was just moved', async () => {
    rows = [row('1', '2026-12-23', '10:00')]
    const { unmount } = await open('?view=day')
    unmount()
    rows = [row('1', '2026-12-23', '12:00')]
    render(<TreatmentsCalendarPage />)

    expect(screen.queryAllByText('10:00', { selector: 'a *' })).toHaveLength(0)
    await settle()
    expect(screen.getAllByText('12:00', { selector: 'a *' }).length).toBeGreaterThan(0)
  })
})

describe('when it cannot be read', () => {
  const fail = async () => new Response('{"error":"boom"}', { status: 500 })

  it('says so instead of showing an empty calendar, and tries again once', async () => {
    rows = [row('1', '2026-12-24', '10:00')]
    fetchMock.mockImplementation(fail)
    await open()
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('loadFailedTitle')
    expect(screen.queryByText('treatments.calendar.emptyToday')).toBeNull()

    fetchMock.mockClear()
    fetchMock.mockImplementation(async (url) => answer(url))
    fireEvent.click(within(alert).getByRole('button'))
    await settle()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(editLinks('1').length).toBeGreaterThan(0)
  })

  it('says it about today without hiding the month that did arrive', async () => {
    rows = [row('1', '2027-01-15', '10:00')]
    fetchMock.mockImplementation(async (url) => (url.includes('2026-12-01') ? fail() : answer(url)))
    await open('?date=2027-01-15')

    expect(editLinks('1').length).toBeGreaterThan(0)
    expect(screen.getByRole('alert').parentElement?.textContent).toContain('common.today')
  })
})

describe('days and hours', () => {
  it('still lives in today after 18:00 in Mexico', async () => {
    rows = [row('today', '2026-12-23', '10:00'), row('tomorrow', '2026-12-24', '10:00')]
    await open('?view=day')

    expect(editLinks('today').length).toBeGreaterThan(0)
    expect(editLinks('tomorrow')).toHaveLength(0)
    expect(screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent)).toContain('miércoles, 23 de diciembre de 2026')
  })

  it('moves on to the new day by itself, for whoever leaves it open overnight', async () => {
    rows = [row('today', '2026-12-23', '10:00'), row('tomorrow', '2026-12-24', '10:00')]
    await open('?view=day')
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 60 * 1000) })

    expect(editLinks('tomorrow').length).toBeGreaterThan(0)
    expect(editLinks('today')).toHaveLength(0)
    expect(screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent)).toContain('jueves, 24 de diciembre de 2026')
  })

  it('puts each appointment of the week under its own day', async () => {
    rows = [row('1', '2026-12-23', '10:00')]
    await open('?view=week')

    expect(document.querySelector('a[href="/treatments?create=true&date=2026-12-23"]')?.parentElement?.textContent).toContain('Ana1')
  })

  it('shows in the day the ones before 8:00, after 19:30 and without an hour', async () => {
    rows = [
      row('early', '2027-01-15', '07:00'),
      row('late', '2027-01-15', '21:15'),
      row('none', '2027-01-15', null),
      row('same', '2027-01-15', '21:15'),
    ]
    await open('?view=day&date=2027-01-15')

    // Once in the hours of the computer and once in the list of the phone
    for (const { id } of rows) expect(editLinks(id)).toHaveLength(2)
  })

  it('does not show as free the half hours that a long appointment takes', async () => {
    rows = [row('1', '2027-01-15', '10:00', { minutes: 90 })]
    await open('?view=day&date=2027-01-15')
    const hour = (time: string) => screen.getByRole('link', { name: new RegExp(`addAt ${time}`) }).parentElement?.textContent

    expect(hour('11:00')).toContain('treatments.calendar.busyUntil 11:30')
    expect(hour('11:30')).not.toContain('busyUntil')
  })

  it('goes from one period to the next without skipping any', async () => {
    await open('?date=2027-01-31')
    await press(/next.month/)
    expect(window.location.search).toBe('?date=2027-02-01')

    await press(/viewWeek/)
    fireEvent.click(screen.getByRole('button', { name: /previous.week/ }))
    fireEvent.click(screen.getByRole('button', { name: /previous.week/ }))
    await settle()
    expect(window.location.search).toBe('?date=2027-01-18&view=week')

    await press(/common.today/)
    expect(window.location.search).toBe('?view=week')
  })
})

describe('what each day says', () => {
  it('counts the ones that do not fit', async () => {
    rows = Array.from({ length: 22 }, (_, index) => row(`${index}`, '2027-01-15', `${String(index % 12 + 8).padStart(2, '0')}:00`))
    await open('?date=2027-01-15')
    const cell = screen.getByRole('button', { name: /viernes, 15 de enero, .* 22/ }).parentElement!

    expect(within(cell).getAllByRole('link')).toHaveLength(2)
    expect(cell.textContent).toContain('treatments.calendar.more 20')
    // Three dots and the rest, on a phone
    expect(cell.textContent).toContain('+19')
  })

  it('gives each status its own sign, also in the days that passed', async () => {
    rows = [
      row('1', '2026-12-01', '09:00'),
      row('2', '2026-12-02', '09:00', { status: 'completed' }),
      row('3', '2026-12-03', '09:00', { status: 'cancelled' }),
      row('4', '2026-12-04', '09:00', { status: 'completed', is_refunded: true }),
    ]
    await open()
    const signs = rows.map(({ id }) => editLinks(id)[0].querySelector('svg')?.getAttribute('class')?.match(/lucide-(\S+)/)?.[1])

    expect(new Set(signs).size).toBe(4)
    expect(editLinks('1')[0].textContent).toContain('states.unclosed')
    expect(editLinks('4')[0].textContent).toContain('status.refunded')
  })

  it('stands a patient without a last name', async () => {
    rows = [row('1', '2026-12-24', '10:00', { patient: { id: 'p1', first_name: 'Solo', last_name: null } })]
    await open()

    expect(editLinks('1')[0].textContent).toContain('Solo')
  })
})

describe('without a mouse', () => {
  it('opens the day from its button, and gives the focus back when it closes', async () => {
    rows = [row('1', '2026-12-24', '10:00')]
    await open()
    const day = screen.getByRole('button', { name: /jueves, 24 de diciembre/ })
    fireEvent.click(day)
    await settle()
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByRole('link', { name: /Ana1 Prueba/ }).getAttribute('href')).toBe('/treatments?edit=1')
    expect(within(panel).getByRole('link', { name: /addOn/ }).getAttribute('href')).toBe('/treatments?create=true&date=2026-12-24')

    fireEvent.keyDown(panel, { key: 'Escape' })
    await settle()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(day)
  })

  it('offers to schedule in every day of the week, busy or not, and at every hour of the day', async () => {
    rows = [row('1', '2026-12-24', '10:00')]
    await open('?view=week')
    for (let day = 20; day <= 26; day++) {
      expect(document.querySelectorAll(`a[href="/treatments?create=true&date=2026-12-${day}"]`)).toHaveLength(2)
    }

    await press(/viewDay/)
    expect(screen.getByRole('link', { name: /addAt 10:30/ }).getAttribute('href')).toBe('/treatments?create=true&date=2026-12-23&time=10%3A30')
  })
})

describe('what each person can do', () => {
  const addLinks = () => document.querySelectorAll('a[href*="create=true"]')

  it('does not offer to schedule to whoever may only look', async () => {
    permissions = { workspaceRole: 'viewer', clinicRole: 'viewer', permissions: { 'treatments.view': true } }
    rows = [row('1', '2026-12-24', '10:00')]
    await open('?view=week')
    expect(addLinks()).toHaveLength(0)
    expect(editLinks('1').length).toBeGreaterThan(0)

    await press(/viewDay/)
    expect(addLinks()).toHaveLength(0)

    await press(/viewMonth/)
    await press(/jueves, 24 de diciembre/)
    expect(within(screen.getByRole('dialog')).getAllByRole('link')).toHaveLength(1)
  })

  it('offers it to whoever may add treatments, although they may not change them', async () => {
    permissions = { workspaceRole: 'viewer', clinicRole: 'assistant', permissions: { 'treatments.view': true, 'treatments.create': true } }
    await open('?view=week')

    expect(addLinks().length).toBeGreaterThan(0)
  })
})
