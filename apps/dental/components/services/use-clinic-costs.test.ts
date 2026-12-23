import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useClinicCosts } from './use-clinic-costs'

const fetchMock = vi.fn()

/** Answers of the API by path. A number is the status of a failure, 0 when there is no connection. */
function answer(routes: Record<string, unknown>) {
  fetchMock.mockImplementation(async (url: string) => {
    const reply = routes[url]
    if (reply === 0) throw new TypeError('Failed to fetch')
    if (typeof reply === 'number') return new Response(JSON.stringify({ error: 'Forbidden' }), { status: reply })
    return new Response(JSON.stringify(reply), { status: 200 })
  })
}

const perMinute = (cents: number, monthly = 3585050, minutes = 8448) => ({
  data: { per_minute_cents: cents, monthly_fixed_cents: monthly, effective_minutes_per_month: minutes },
})

describe('useClinicCosts', () => {
  beforeEach(() => vi.stubGlobal('fetch', fetchMock))
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('is undefined while it is being read and then gives the cost per minute', async () => {
    answer({ '/api/time/cost-per-minute': perMinute(424) })
    const { result } = renderHook(() => useClinicCosts())

    expect(result.current.costs).toBeUndefined()
    await waitFor(() => expect(result.current.costs).toEqual({ perMinuteCents: 424, missing: null }))
  })

  it('says what is missing', async () => {
    answer({ '/api/time/cost-per-minute': perMinute(0, 3585050, 0) })
    const schedule = renderHook(() => useClinicCosts())
    await waitFor(() => expect(schedule.result.current.costs?.missing).toBe('schedule'))

    answer({ '/api/time/cost-per-minute': perMinute(0, 0) })
    const fixedCosts = renderHook(() => useClinicCosts())
    await waitFor(() => expect(fixedCosts.result.current.costs?.missing).toBe('fixed_costs'))
  })

  it('does not call a very small cost per minute a missing one', async () => {
    answer({ '/api/time/cost-per-minute': perMinute(0, 1000) })
    const { result } = renderHook(() => useClinicCosts())
    await waitFor(() => expect(result.current.costs).toEqual({ perMinuteCents: 0, missing: null }))
  })

  it('takes the cost from the list of services when the role cannot see the costs of the clinic', async () => {
    answer({
      '/api/time/cost-per-minute': 403,
      '/api/services': [
        { est_minutes: null, fixed_cost_cents: 0 },
        { est_minutes: 45, fixed_cost_cents: 19080 },
      ],
    })
    const { result } = renderHook(() => useClinicCosts())
    await waitFor(() => expect(result.current.costs).toEqual({ perMinuteCents: 424, missing: null }))
  })

  it('does not make up a cost when that role has no service to take it from', async () => {
    answer({ '/api/time/cost-per-minute': 403, '/api/services': [] })
    const { result } = renderHook(() => useClinicCosts())
    await waitFor(() => expect(result.current.costs).toEqual({ perMinuteCents: 0, missing: 'unknown' }))
  })

  it('is null when it could not be read and can be read again', async () => {
    answer({ '/api/time/cost-per-minute': 0 })
    const { result } = renderHook(() => useClinicCosts())
    await waitFor(() => expect(result.current.costs).toBeNull())

    answer({ '/api/time/cost-per-minute': perMinute(424) })
    await act(() => result.current.reload())
    expect(result.current.costs?.perMinuteCents).toBe(424)

    answer({ '/api/time/cost-per-minute': 500 })
    await act(() => result.current.reload())
    expect(result.current.costs).toBeNull()
  })
})
