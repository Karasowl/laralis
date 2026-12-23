import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toastSuccess, toastError } = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})

import { useTimeSettings } from './use-time-settings'

type Reply = { status?: number; body: unknown }
let replies: Record<string, () => Reply>
const posts: Array<Record<string, unknown>> = []

// Clinic A holds the figures of the reference clinic: 33,750.50 of costs plus 2,100.00 of depreciation
const COSTS = [
  { id: 'c1', concept: 'Renta del local', category: 'rent', amount_cents: 1850000 },
  { id: 'c2', concept: 'Luz y agua', category: 'utilities', amount_cents: 325050 },
  { id: 'c3', concept: 'Sueldo de asistente', category: 'salaries', amount_cents: 1200000 },
]
const TIME = { work_days: 22, hours_per_day: 8, real_pct: 80, monthly_goal_cents: null, working_days_config: null }

beforeEach(() => {
  posts.length = 0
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
      return Response.json({ data: { ...TIME, ...body } })
    }
    const { status = 200, body } = replies[url]()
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
    replies['/api/fixed-costs?clinicId=A'] = () => ({ status: 500, body: { error: 'boom' } })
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

  it('says that the cost is unknown for a role that cannot see the fixed costs', async () => {
    replies['/api/fixed-costs?clinicId=A'] = () => ({ status: 403, body: { error: 'Forbidden' } })
    replies['/api/assets/summary?clinicId=A'] = () => ({ status: 403, body: { error: 'Forbidden' } })
    const { result } = await load()
    expect(result.current.costsAvailable).toBe(false)
    expect(result.current.settings.work_days).toBe(22)
    expect(toastError).not.toHaveBeenCalled()
  })

  it('shows a plain message when there is no connection', async () => {
    const { result } = await load()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await act(async () => { expect(await result.current.saveSettings({ work_days: 20 })).toBe(false) })
    expect(toastError).toHaveBeenCalledWith('time.messages.noConnection')
    expect(result.current.settings.work_days).toBe(22)
  })
})
