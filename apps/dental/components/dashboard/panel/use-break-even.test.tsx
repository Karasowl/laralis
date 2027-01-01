import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBreakEven, useBreakEvenNumbers } from './use-break-even'
import type { RevenueAnswer } from './use-period-numbers'

const MAY = { from: '2026-05-01', to: '2026-05-31' }

let answers: Record<string, unknown>
// The request hook may remember what it answered about a clinic, so each test has its own
let clinic = ''
let test = 0

beforeEach(() => {
  clinic = `clinic-${test += 1}`
  answers = {
    '/api/fixed-costs': { data: [{ amount_cents: 4_000_000 }] },
    '/api/assets/summary': { data: { monthly_depreciation_cents: 0 } },
    '/api/settings/time': { data: { work_days: 26, monthly_goal_cents: 9_000_000 } },
    '/api/equilibrium/variable-cost': { data: { variableCostPercentage: 20, sampleSize: 4 } },
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = answers[url.split('?')[0]]
    return { ok: Boolean(body), status: body ? 200 : 400, statusText: 'Error', text: async () => JSON.stringify(body ?? {}) }
  }))
})

afterEach(() => { vi.unstubAllGlobals() })

const render = (clinicId: string | null = clinic, income: RevenueAnswer | null = null) =>
  renderHook(() => {
    const breakEven = useBreakEven(clinicId, MAY)
    return { ...breakEven, numbers: useBreakEvenNumbers(breakEven.answers, MAY, income) }
  })
const asked = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url))

describe('useBreakEven', () => {
  it('works out the period from the answers of the clinic', async () => {
    const { result } = render()
    expect(result.current).toMatchObject({ numbers: null, loading: true, failed: false })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.numbers).toMatchObject({ breakEvenCents: 5_000_000, workDays: 26 })
    expect(result.current.goalCents).toBe(9_000_000)
  })

  it('takes from the income the days that the clinic was open', async () => {
    const activity = { elapsed_from: '2026-05-17', elapsed_to: '2026-05-20', worked_days: 3 }
    const { result } = render(clinic, { data: { total_cents: 1_000_000, ...activity } })
    await waitFor(() => expect(result.current.numbers).toMatchObject({ workDays: 26, workedDays: 3, remainingWorkDays: 9 }))
  })

  it('never turns a failed request into a goal of zero', async () => {
    delete answers['/api/fixed-costs']
    const { result } = render()
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.numbers).toBeNull()

    answers['/api/fixed-costs'] = { data: [{ amount_cents: 2_000_000 }] }
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.numbers?.breakEvenCents).toBe(2_500_000))
    expect(asked().filter((url) => url.startsWith('/api/assets'))).toHaveLength(1)
  })

  it('asks only for the goal, because the person may not be allowed to see the other settings', async () => {
    const { result } = render()
    await waitFor(() => expect(result.current.goalCents).toBe(9_000_000))
    expect(asked().filter((url) => url.startsWith('/api/settings'))).toEqual([
      `/api/settings/time?clinicId=${clinic}&only=goal`,
    ])
  })

  it('asks for nothing without a clinic', () => {
    const { result } = render(null)
    expect(fetch).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ numbers: null, loading: false, failed: false })
  })

  it('shows the goal that was just saved until the server sends another one', async () => {
    const { result } = render()
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setGoalCents(null))
    expect(result.current.goalCents).toBeNull()

    answers['/api/settings/time'] = { data: { work_days: 26, monthly_goal_cents: 7_000_000 } }
    await act(async () => { await result.current.refresh() })
    expect(result.current.goalCents).toBe(7_000_000)
  })
})

it('keeps a profit goal after a save and recalculates collections with new costs', async () => {
  const { result } = render()
  await waitFor(() => expect(result.current.loading).toBe(false))
  act(() => result.current.setGoalCents(null, 2_000_000))
  expect(result.current.numbers?.profitPlan?.revenueCents).toBe(7_500_000)
  answers['/api/settings/time'] = { data: { work_days: 26, monthly_profit_goal_cents: 2_000_000 } }
  answers['/api/fixed-costs'] = { data: [{ amount_cents: 6_000_000 }] }
  await act(async () => { await result.current.refresh() })
  expect(result.current.numbers?.profitPlan?.revenueCents).toBe(10_000_000)
  act(() => result.current.setGoalCents(9_000_000))
  expect(result.current.numbers?.profitPlan).toBeNull()
  expect(result.current.goalCents).toBe(9_000_000)
})
