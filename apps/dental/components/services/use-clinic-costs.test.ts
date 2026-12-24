import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useClinicCosts } from './use-clinic-costs'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})

const fetchMock = vi.fn()

/** Answers of the API by path. A number is the status of a failure, 0 when there is no connection. */
function answer(routes: Record<string, unknown>) {
  fetchMock.mockImplementation(async (url: string) => {
    const reply = routes[url.split('?')[0]] ?? 404
    if (reply === 0) throw new TypeError('Failed to fetch')
    if (typeof reply === 'number') return new Response(JSON.stringify({ error: reply === 403 ? 'Forbidden' : 'Broken' }), { status: reply })
    return new Response(JSON.stringify(reply), { status: 200 })
  })
}

const requested = () => fetchMock.mock.calls.map(([url]) => String(url).split('?')[0])

/** 22 days of 8 hours at 80% are 8,448 minutes, and 35,850.50 pesos a month make 4.24 for each one */
const clinic = (changes: Record<string, unknown> = {}) => ({
  '/api/services': [],
  '/api/settings/time': { data: { work_days: 22, hours_per_day: 8, real_pct: 80 } },
  '/api/fixed-costs': { data: [{ amount_cents: 3375050 }] },
  '/api/assets/summary': { data: { monthly_depreciation_cents: 210000 } },
  ...changes,
})

async function read(routes: Record<string, unknown>) {
  answer(routes)
  const { result } = renderHook(() => useClinicCosts())
  await waitFor(() => expect(result.current.costs).not.toBeUndefined())
  return result.current.costs
}

describe('useClinicCosts', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'clinicId=clinic-1; path=/'
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('uses the same cost per minute that the list of services shows', async () => {
    answer(clinic({
      '/api/services': [
        { est_minutes: null, fixed_cost_cents: 0 },
        { est_minutes: 45, fixed_cost_cents: 23445 },
      ],
    }))
    const { result } = renderHook(() => useClinicCosts())

    expect(result.current.costs).toBeUndefined()
    await waitFor(() => expect(result.current.costs).toEqual({ perMinuteCents: 521, missing: null }))
    expect(requested()).toEqual(['/api/services'])
  })

  it('works it out from the schedule and the monthly costs when there are no services yet', async () => {
    expect(await read(clinic())).toEqual({ perMinuteCents: 424, missing: null })
  })

  it('says what is missing', async () => {
    const service = { est_minutes: 45, fixed_cost_cents: 0 }
    expect(await read(clinic({ '/api/services': [service], '/api/settings/time': { data: null } }))).toMatchObject({ missing: 'schedule' })
    expect(
      await read(clinic({ '/api/services': [service], '/api/fixed-costs': { data: [] }, '/api/assets/summary': { data: { monthly_depreciation_cents: 0 } } }))
    ).toMatchObject({ missing: 'fixed_costs' })
  })

  it('does not call a very small cost per minute a missing one', async () => {
    const costs = await read(clinic({ '/api/fixed-costs': { data: [{ amount_cents: 1000 }] }, '/api/assets/summary': { data: { monthly_depreciation_cents: 0 } } }))
    expect(costs).toEqual({ perMinuteCents: 0, missing: null })
  })

  it('does not make up a cost for a role that cannot see it', async () => {
    expect(await read(clinic({ '/api/fixed-costs': 403 }))).toMatchObject({ missing: 'unknown' })
    expect(await read(clinic({ '/api/settings/time': 403, '/api/fixed-costs': 403, '/api/assets/summary': 403 }))).toMatchObject({ missing: 'unknown' })
  })

  it('is null when it could not be read and can be read again', async () => {
    answer(clinic({ '/api/services': 0 }))
    const { result } = renderHook(() => useClinicCosts())
    await waitFor(() => expect(result.current.costs).toBeNull())

    // Not a passing failure, which may be tried again for a while before giving up
    answer(clinic({ '/api/fixed-costs': 400 }))
    await act(() => result.current.reload())
    expect(result.current.costs).toBeNull()

    answer(clinic())
    await act(() => result.current.reload())
    expect(result.current.costs).toEqual({ perMinuteCents: 424, missing: null })
  })
})
