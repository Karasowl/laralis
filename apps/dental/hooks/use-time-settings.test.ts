import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { toastSuccess, toastError } = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }))
vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t }
})

import { useTimeSettings } from './use-time-settings'

type Reply = { status?: number; body: unknown }
let replies: Record<string, () => Reply>
const posts: Array<Record<string, unknown>> = []
// An answer that is on its way until the test lets it go
let onItsWay: { reads?: Promise<void>; save?: Promise<void> }

// Clinic A holds the figures of the reference clinic: 33,750.50 of costs plus 2,100.00 of depreciation
const COSTS = [
  { id: 'c1', concept: 'Renta del local', category: 'rent', amount_cents: 1850000 },
  { id: 'c2', concept: 'Luz y agua', category: 'utilities', amount_cents: 325050 },
  { id: 'c3', concept: 'Sueldo de asistente', category: 'salaries', amount_cents: 1200000 },
]
const TIME = { work_days: 22, hours_per_day: 8, real_pct: 80, monthly_goal_cents: null, working_days_config: null }

beforeEach(() => {
  posts.length = 0
  onItsWay = {}
  toastSuccess.mockClear()
  toastError.mockClear()
  replies = {
    '/api/settings/time?clinicId=A': () => ({ body: { data: TIME } }),
    '/api/fixed-costs?clinicId=A': () => ({ body: { data: COSTS } }),
    '/api/assets/summary?clinicId=A': () => ({ body: { data: { monthly_depreciation_cents: 210000 } } }),
    '/api/settings/time?clinicId=B': () => ({ body: { data: null } }),
    '/api/fixed-costs?clinicId=B': () => ({ body: { data: COSTS } }),
    '/api/assets/summary?clinicId=B': () => ({ body: { data: { monthly_depreciation_cents: 0 } } }),
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      posts.push(body)
      await onItsWay.save
      return Response.json({ data: { ...TIME, ...body } })
    }
    const { status = 200, body } = replies[url]()
    await onItsWay.reads
    return Response.json(body, { status })
  }))
})

const load = async (clinicId = 'A') => {
  const view = renderHook(({ id }) => useTimeSettings({ clinicId: id }), { initialProps: { id: clinicId } })
  await waitFor(() => expect(view.result.current.ready).toBe(true))
  return view
}

describe('useTimeSettings', () => {
  it('does not round the hours before getting the productive minutes', async () => {
    const { result } = await load()
    expect(result.current.totalFixedCosts).toBe(3585050)
    expect(result.current.calculations).toMatchObject({
      hoursMonth: 176,
      hoursYear: 2112,
      minutesMonth: 10560,
      realMinutesMonth: 8448,
      realMinutesYear: 101376,
      fixedCostPerMinuteCents: 424,
      fixedCostPerHourCents: 25440,
    })
    expect(result.current.calculations.realHoursMonth).toBeCloseTo(140.8, 5)
    expect(result.current.calculations.realHoursYear).toBeCloseTo(1689.6, 5)
  })

  it('saves what it receives and shows it at once, without going back to loading', async () => {
    const { result } = await load()
    const seen: boolean[] = []
    await act(async () => {
      const saving = result.current.saveSettings({ work_days: 20, monthly_goal_cents: 5000000 })
      seen.push(result.current.ready)
      expect(await saving).toBe(true)
    })
    expect(seen).toEqual([true])
    expect(posts).toEqual([{ work_days: 20, monthly_goal_cents: 5000000, clinic_id: 'A' }])
    expect(result.current.settings.work_days).toBe(20)
    expect(result.current.calculations.realMinutesMonth).toBe(7680)
    expect(toastSuccess).toHaveBeenCalledWith('time.messages.saved')
  })

  it('keeps the figures on screen when a refresh fails', async () => {
    const { result } = await load()
    // Not a passing failure, which may be tried again for a while before giving up
    replies['/api/fixed-costs?clinicId=A'] = () => ({ status: 400, body: { error: 'boom' } })
    let ok = true
    await act(async () => { ok = await result.current.refreshData() })
    expect(ok).toBe(false)
    expect(result.current.totalFixedCosts).toBe(3585050)
    expect(result.current.calculations.fixedCostPerMinuteCents).toBe(424)
  })

  it('does not show the time of another clinic', async () => {
    const { result, rerender } = await load()
    rerender({ id: 'B' })
    expect(result.current.ready).toBe(false)
    await waitFor(() => expect(result.current.ready).toBe(true))
    expect(result.current.hasRecord).toBe(false)
    expect(result.current.settings.work_days).toBe(0)
    expect(result.current.calculations.fixedCostPerMinuteCents).toBe(0)
  })

  // The shared requests are about to give the reason translated
  it.each(['Forbidden', 'connection.forbidden'])('says that the cost is unknown for a role that cannot see the fixed costs: %s', async (error) => {
    replies['/api/fixed-costs?clinicId=A'] = () => ({ status: 403, body: { error } })
    replies['/api/assets/summary?clinicId=A'] = () => ({ status: 403, body: { error } })
    const { result } = await load()
    expect(result.current.costsAvailable).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.settings.work_days).toBe(22)
    expect(toastError).not.toHaveBeenCalled()
  })

  it('shows a plain message when there is no connection', async () => {
    const { result } = await load()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await act(async () => { expect(await result.current.saveSettings({ work_days: 20 })).toBe(false) })
    // Its own text, or the shared one that is about to come
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/^(time\.messages\.noConnection|connection\.offline)$/))
    expect(result.current.settings.work_days).toBe(22)
  })
})

describe('coming back to the tab', () => {
  const RENT_GOES_UP = [{ ...COSTS[0], amount_cents: 3500000 }, ...COSTS.slice(1)]
  const requests = () => vi.mocked(fetch).mock.calls.length
  const held = () => {
    let release = () => {}
    const answer = new Promise<void>((resolve) => { release = resolve })
    return { answer, release: () => act(async () => release()) }
  }
  /** From another tab the browser tells it twice */
  const comeBack = (afterMs: number) => {
    vi.advanceTimersByTime(afterMs)
    return act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
  }
  const open = (refreshOnReturn = true) => {
    const loading: boolean[] = []
    const view = renderHook(() => {
      const time = useTimeSettings({ clinicId: 'A', refreshOnReturn })
      loading.push(time.loading)
      return time
    })
    return { ...view, loading }
  }
  const openAndRead = async (refreshOnReturn?: boolean) => {
    const view = open(refreshOnReturn)
    await waitFor(() => expect(view.result.current.ready).toBe(true))
    vi.mocked(fetch).mockClear()
    view.loading.length = 0
    return view
  }

  // Only the clock: waitFor needs the timers
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows what changed from another device, without saying that it is loading', async () => {
    const { result, loading } = await openAndRead()
    replies['/api/fixed-costs?clinicId=A'] = () => ({ body: { data: RENT_GOES_UP } })
    await comeBack(5000)
    await waitFor(() => expect(result.current.totalFixedCosts).toBe(5235050))
    expect(result.current.calculations.fixedCostPerMinuteCents).toBe(620)
    expect(requests()).toBe(3)
    expect(loading).not.toContain(true)
  })

  it('rests 5 seconds after each reading', async () => {
    await openAndRead()
    await comeBack(4999)
    expect(requests()).toBe(0)
    await comeBack(1)
    expect(requests()).toBe(3)
    await comeBack(4999)
    expect(requests()).toBe(3)
    await comeBack(1)
    expect(requests()).toBe(6)
  })

  it('does not read when the person leaves the tab, nor after leaving the screen', async () => {
    const { unmount } = await openAndRead()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await comeBack(5000)
    visibility.mockRestore()
    unmount()
    await comeBack(5000)
    expect(requests()).toBe(0)
  })

  it('does not read until the first reading ends', async () => {
    const { answer, release } = held()
    onItsWay.reads = answer
    const { result } = open()
    await comeBack(60000)
    expect(requests()).toBe(3)
    await release()
    expect(result.current.ready).toBe(true)
  })

  it('does not read while something is being saved', async () => {
    const { result } = await openAndRead()
    const { answer, release } = held()
    onItsWay.save = answer
    act(() => { void result.current.saveSettings({ work_days: 20 }) })
    await comeBack(5000)
    expect(requests()).toBe(1)
    await release()
    expect(result.current.settings.work_days).toBe(20)
    await comeBack(0)
    expect(requests()).toBe(4)
  })

  it('keeps what was saved when a reading that began before brings the settings of then', async () => {
    const { result } = await openAndRead()
    const { answer, release } = held()
    onItsWay.reads = answer
    replies['/api/fixed-costs?clinicId=A'] = () => ({ body: { data: RENT_GOES_UP } })
    await comeBack(5000)
    await act(async () => { await result.current.saveSettings({ work_days: 20 }) })
    await release()
    expect(result.current.totalFixedCosts).toBe(5235050)
    expect(result.current.settings.work_days).toBe(20)
  })

  it('says nothing and keeps the figures when it cannot read', async () => {
    const { result } = await openAndRead()
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    await comeBack(5000)
    expect(requests()).toBe(3)
    expect(result.current.totalFixedCosts).toBe(3585050)
    expect(result.current.error).toBeNull()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('stays still where the screen did not ask for it', async () => {
    await openAndRead(false)
    await comeBack(5000)
    expect(requests()).toBe(0)
  })
})
