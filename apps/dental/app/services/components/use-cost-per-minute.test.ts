import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Service } from '@/hooks/use-services'
import { useCostPerMinute } from './use-cost-per-minute'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t }
})

const NOTHING: Service[] = []
let fixedCosts: Array<{ amount_cents: number }>
const requests = vi.fn(async (url: string) => {
  const answers: Record<string, unknown> = {
    '/api/settings/time?clinicId=A': { work_days: 22, hours_per_day: 8, real_pct: 80 },
    '/api/fixed-costs?clinicId=A': fixedCosts,
    '/api/assets/summary?clinicId=A': { monthly_depreciation_cents: 210000 * fixedCosts.length },
  }
  return Response.json({ data: answers[url] })
})

beforeEach(() => {
  fixedCosts = []
  requests.mockClear()
  vi.stubGlobal('fetch', requests)
  // Only the clock: waitFor needs the timers
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const comeBackLater = () => {
  vi.advanceTimersByTime(5000)
  return act(async () => { window.dispatchEvent(new Event('focus')) })
}

it('notices the costs that were added in another tab before the first service exists', async () => {
  const { result } = renderHook(() => useCostPerMinute({ services: NOTHING, loading: false, clinicId: 'A', enabled: true }))
  await waitFor(() => expect(result.current).toBe(0))
  fixedCosts = [{ amount_cents: 3375050 }]
  await comeBackLater()
  await waitFor(() => expect(result.current).toBe(424))
})

it('asks for nothing when the list already brings it, nor for somebody who cannot create services', async () => {
  const listed = [{ est_minutes: 45, fixed_cost_cents: 19080 }] as Service[]
  const withServices = renderHook(() => useCostPerMinute({ services: listed, loading: false, clinicId: 'A', enabled: true }))
  const withoutPermission = renderHook(() => useCostPerMinute({ services: NOTHING, loading: false, clinicId: 'A', enabled: false }))
  await comeBackLater()
  expect(withServices.result.current).toBe(424)
  expect(withoutPermission.result.current).toBeUndefined()
  expect(requests).not.toHaveBeenCalled()
})
