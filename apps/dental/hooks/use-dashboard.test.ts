import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardAggregator, useDashboard } from './use-dashboard'

const mocks = vi.hoisted(() => ({ fetchAll: vi.fn() }))

vi.mock('@/hooks/use-api', () => ({
  useParallelApi: () => ({ fetchAll: mocks.fetchAll, loading: false }),
}))

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))

type Request = { endpoint: string }

/** Answers like the dashboard routes do for a period with the given income and treatments. */
function answer(requests: Request[], revenue: number, treatments: number) {
  return requests.map(({ endpoint }) => {
    if (endpoint.includes('/charts/revenue')) return { revenue: [] }
    if (endpoint.includes('/charts/categories')) return { categories: [] }
    if (endpoint.includes('/dashboard/revenue')) return { revenue: { current: revenue, previous: 0 } }
    if (endpoint.includes('/dashboard/expenses')) return { expenses: { current: 0, previous: 0 } }
    if (endpoint.includes('/dashboard/patients')) return { patients: { total: 30, new: 0, attended: 0, active: 0 } }
    if (endpoint.includes('/dashboard/treatments')) {
      return { treatments: { total: treatments, completed: treatments, pending: 0 } }
    }
    if (endpoint.includes('/dashboard/activities')) return []
    return {}
  })
}

describe('DashboardAggregator patient metrics', () => {
  it('keeps attended and active counts returned by the API', () => {
    const metrics = DashboardAggregator.aggregateMetrics([
      {},
      {},
      { patients: { total: 191, new: 3, attended: 27, active: 44 } },
      {},
      {},
      {},
    ])

    expect(metrics.patients).toEqual({
      total: 191,
      new: 3,
      attended: 27,
      active: 44,
      change: null,
    })
  })

  it('accepts the flat API response shape for attended patients', () => {
    const metrics = DashboardAggregator.aggregateMetrics([{}, {}, { attended: 8 }, {}, {}, {}])
    expect(metrics.patients.attended).toBe(8)
  })
})

describe('useDashboard periods', () => {
  beforeEach(() => {
    mocks.fetchAll.mockReset()
    // All the treatments of the clinic, none of them in the selected month.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [
        { status: 'completed', price_cents: 250000, amount_paid_cents: 250000, treatment_date: '2026-05-10' },
        { status: 'completed', price_cents: 250000, amount_paid_cents: 250000, treatment_date: '2026-05-11' },
      ],
    }))))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('keeps the chart when its new detail could not be loaded', async () => {
    let fail = false
    mocks.fetchAll.mockImplementation(async (requests: Request[]) => fail
      ? requests.map(() => ({}))
      : answer(requests, 0, 0).map((response, index) => requests[index].endpoint.includes('/charts/revenue')
        ? { revenue: [{ month: '1 dic', revenue: 5, expenses: 0 }] }
        : response))
    const { result, rerender } = renderHook(
      ({ detail }: { detail: 'day' | 'week' }) => useDashboard({ clinicId: 'clinic-1', chartGranularity: detail }),
      { initialProps: { detail: 'day' } }
    )
    await waitFor(() => expect(result.current.charts.revenue).toHaveLength(1))

    fail = true
    mocks.fetchAll.mockClear()
    rerender({ detail: 'week' })
    await waitFor(() => expect(mocks.fetchAll).toHaveBeenCalledTimes(2))
    expect(result.current.charts.revenue).toHaveLength(1)
  })

  it('does not compare with zero when the previous period could not be loaded', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) =>
      answer(requests, 100000, 2).map((response, index) =>
        requests[index].endpoint.includes('date_from=2026-11-01') && requests[index].endpoint.includes('/dashboard/revenue')
          ? {}
          : response))

    const { result } = renderHook(() => useDashboard({
      clinicId: 'clinic-1',
      from: '2026-12-01',
      to: '2026-12-31',
      previousFrom: '2026-11-01',
      previousTo: '2026-11-30',
      comparisonEnabled: true,
    }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.metrics.revenue.current).toBe(100000)
    expect(result.current.comparison).toBeNull()
    expect(result.current.error).toBe('error_generic')
  })

  it('does not compare when the selected period could not be loaded', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) =>
      answer(requests, 100000, 2).map((response, index) =>
        requests[index].endpoint.includes('date_from=2026-12-01') && requests[index].endpoint.includes('/dashboard/revenue')
          ? {}
          : response))

    const { result } = renderHook(() => useDashboard({
      clinicId: 'clinic-1',
      from: '2026-12-01',
      to: '2026-12-31',
      previousFrom: '2026-11-01',
      previousTo: '2026-11-30',
      comparisonEnabled: true,
    }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.comparison).toBeNull()
    expect(result.current.error).toBe('error_generic')
  })

  it('shows zero in a month without activity instead of the whole history', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) => answer(requests, 0, 0))

    const { result } = renderHook(() => useDashboard({
      clinicId: 'clinic-1',
      period: 'month',
      from: '2026-12-01',
      to: '2026-12-31',
    }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.metrics.treatments).toEqual({ total: 0, completed: 0, pending: 0 })
    expect(result.current.metrics.revenue.current).toBe(0)
  })

  it('ignores the answer of a period that is no longer selected', async () => {
    const pending: Array<() => void> = []
    mocks.fetchAll.mockImplementation((requests: Request[]) => new Promise(resolve => {
      const isMay = requests[0].endpoint.includes('2026-05-01')
      pending.push(() => resolve(answer(requests, isMay ? 7775000 : 1000, isMay ? 31 : 1)))
    }))

    const { result, rerender } = renderHook(
      ({ from, to }) => useDashboard({ clinicId: 'clinic-1', period: 'custom', from, to }),
      { initialProps: { from: '2026-05-01', to: '2026-05-31' } }
    )
    rerender({ from: '2026-06-01', to: '2026-06-30' })
    await waitFor(() => expect(pending).toHaveLength(2))

    await act(async () => { pending[1]() })
    await act(async () => { pending[0]() })

    expect(result.current.metrics.revenue.current).toBe(1000)
    expect(result.current.metrics.treatments.total).toBe(1)
  })

  it('asks only for the chart when its detail changes, and keeps the rest on screen', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) => requests.length === 1
      ? [{ revenue: [{ month: 'Sem', revenue: 5, expenses: 0 }] }]
      : answer(requests, 1000, 1))

    const { result, rerender } = renderHook(
      ({ chartGranularity }) => useDashboard({
        clinicId: 'clinic-1', from: '2026-12-01', to: '2026-12-31', chartGranularity,
      }),
      { initialProps: { chartGranularity: 'day' as 'day' | 'week' } }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mocks.fetchAll).toHaveBeenCalledTimes(1)

    rerender({ chartGranularity: 'week' })
    expect(result.current.loading).toBe(false)
    await waitFor(() => expect(result.current.charts.revenue).toHaveLength(1))

    expect(mocks.fetchAll).toHaveBeenCalledTimes(2)
    expect(mocks.fetchAll.mock.calls[1][0]).toHaveLength(1)
    expect(mocks.fetchAll.mock.calls[1][0][0].endpoint).toContain('granularity=week')
    expect(result.current.metrics.revenue.current).toBe(1000)
  })

  it('asks for the chart again when the person goes back to the first detail', async () => {
    let release: () => void = () => {}
    mocks.fetchAll.mockImplementation((requests: Request[]) => requests.length === 1
      ? Promise.resolve([{ revenue: [{ month: requests[0].endpoint.match(/granularity=(\w+)/)![1], revenue: 5, expenses: 0 }] }])
      : new Promise(resolve => { release = () => resolve(answer(requests, 1000, 1)) }))

    const { result, rerender } = renderHook(
      ({ chartGranularity }) => useDashboard({ clinicId: 'clinic-1', from: '2026-12-01', to: '2026-12-31', chartGranularity }),
      { initialProps: { chartGranularity: 'day' as 'day' | 'week' } }
    )
    rerender({ chartGranularity: 'week' })
    await waitFor(() => expect(result.current.charts.revenue[0]?.month).toBe('week'))
    await act(async () => { release() })
    rerender({ chartGranularity: 'day' })

    await waitFor(() => expect(result.current.charts.revenue[0]?.month).toBe('day'))
  })

  it('refreshes in the background without going back to the loading state', async () => {
    vi.useFakeTimers()
    mocks.fetchAll.mockImplementation(async (requests: Request[]) => answer(requests, 1000, 1))
    const { result } = renderHook(() => useDashboard({
      clinicId: 'clinic-1',
      from: '2026-12-01',
      to: '2026-12-31',
    }))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.loading).toBe(false)

    let release: () => void = () => {}
    mocks.fetchAll.mockImplementation((requests: Request[]) => new Promise(resolve => {
      release = () => resolve(answer(requests, 2000, 2))
    }))
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
    expect(result.current.loading).toBe(false)

    await act(async () => { release() })
    expect(result.current.metrics.revenue.current).toBe(2000)
  })
  it('asks again only for what failed, and never takes the failure as a zero', async () => {
    mocks.fetchAll.mockImplementationOnce(async (requests: Request[]) => {
      const results: unknown[] = answer(requests, 1000, 1)
      results[0] = {}
      return results
    })
    mocks.fetchAll.mockImplementationOnce(async (requests: Request[]) => answer(requests, 1000, 1))
    const { result } = renderHook(() => useDashboard({ clinicId: 'clinic-1', from: '2026-12-01', to: '2026-12-31' }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mocks.fetchAll.mock.calls[1][0]).toHaveLength(1)
    expect(result.current.error).toBeNull()
    expect(result.current.metrics.revenue.current).toBe(1000)
  })

  it('says that something is missing and keeps what did arrive', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) =>
      answer(requests, 1000, 1).map((data, index) => requests[index].endpoint.includes('/patients') ? {} : data))
    const { result } = renderHook(() => useDashboard({ clinicId: 'clinic-1', from: '2026-12-01', to: '2026-12-31' }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('error_generic')
    expect(result.current.metrics.revenue.current).toBe(1000)
  })

  it('compares every card with the previous period', async () => {
    mocks.fetchAll.mockImplementation(async (requests: Request[]) => requests.map(({ endpoint }) => {
      const isPrevious = endpoint.includes('2026-11-01')
      return answer([{ endpoint }], isPrevious ? 2000 : 3000, isPrevious ? 4 : 5)[0]
    }))
    const { result } = renderHook(() => useDashboard({
      clinicId: 'clinic-1', from: '2026-12-01', to: '2026-12-31',
      previousFrom: '2026-11-01', previousTo: '2026-11-30', comparisonEnabled: true,
    }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.comparison?.revenue).toMatchObject({ current: 3000, previous: 2000, change: 50, trend: 'up' })
    expect(result.current.comparison?.treatments).toMatchObject({ current: 5, previous: 4, change: 25, trend: 'up' })
    expect(result.current.comparison?.patients).toMatchObject({ current: 0, previous: 0 })
  })
})
