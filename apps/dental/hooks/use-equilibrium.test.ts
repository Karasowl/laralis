import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEquilibrium } from './use-equilibrium'

const mocks = vi.hoisted(() => ({ fetchAll: vi.fn() }))
vi.mock('@/hooks/use-api', () => ({ useParallelApi: () => ({ fetchAll: mocks.fetchAll, loading: false }) }))

const fixedCosts = [{ amount_cents: 1200000 }, { amount_cents: 100000 }]
const answers = (revenue: Record<string, unknown>, time: Record<string, unknown> = { work_days: 20 }) => [
  { data: fixedCosts },
  { data: { monthly_depreciation_cents: 0 } },
  { data: time },
  { data: revenue },
  { data: { variableCostPercentage: 35, sampleSize: 9, period: { days: 90 } } },
]
const december = { clinicId: 'clinic-1', startDate: '2026-12-01', endDate: '2026-12-31' }

describe('useEquilibrium', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 9) })
    mocks.fetchAll.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('has nothing to show when the selected period could not be loaded', async () => {
    mocks.fetchAll.mockResolvedValueOnce(answers({ total_cents: 500000, active_from: '2026-12-01' }))
    const { result, rerender } = renderHook(options => useEquilibrium(options), { initialProps: december })
    await waitFor(() => expect(result.current.data?.currentRevenueCents).toBe(500000))
    expect(result.current.data?.breakEvenRevenueCents).toBe(2000000)

    mocks.fetchAll.mockResolvedValue([...answers({ total_cents: 1 }).slice(0, 4), {}])
    rerender({ ...december, startDate: '2026-11-01', endDate: '2026-11-30' })
    await waitFor(() => expect(result.current.error).toBeTruthy())

    expect(result.current.loading).toBe(false)
    expect(result.current.data).toBeNull()
  })

  it('measures the pace with the days since the first patient, without today', async () => {
    // Opened on Thursday 17. Four days of work until Tuesday 22, today nobody yet
    mocks.fetchAll.mockResolvedValue(answers(
      { total_cents: 800000, active_from: '2026-12-01', elapsed_from: '2026-12-17', elapsed_to: '2026-12-22' },
      {
        work_days: 22,
        working_days_config: {
          manual: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false },
          detected: null,
          useHistorical: false,
        },
      }
    ))
    const { result } = renderHook(() => useEquilibrium(december))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.data).toMatchObject({
      actualDaysWorked: 4,
      // From Wednesday 23 to Thursday 31, today included
      remainingWorkingDays: 7,
      // The days before it opened were not days to reach the goal
      totalWorkDaysInPeriod: 11,
      // 2,400,000 of goal - 800,000, at 200,000 a day
      daysToBreakEven: 8,
    })
  })

  it('never measures the pace with fewer days than the ones really worked', async () => {
    // 20 days a month in the settings, but it opens from Monday to Saturday: 19 days until the 22nd
    mocks.fetchAll.mockResolvedValue(answers(
      { total_cents: 1900000, active_from: '2026-12-01', elapsed_from: '2026-12-01', elapsed_to: '2026-12-22', worked_days: 19 }
    ))
    const { result } = renderHook(() => useEquilibrium(december))
    await waitFor(() => expect(result.current.loading).toBe(false))

    // 500,000 to go at 100,000 a day
    expect(result.current.data).toMatchObject({ actualDaysWorked: 19, daysToBreakEven: 5 })
  })

  it('uses the month of the clinic in a device with another time zone', async () => {
    // January 1st at 00:30 in Mexico City, still December 31 on the device
    vi.setSystemTime(new Date('2027-01-01T06:30:00Z'))
    vi.stubEnv('TZ', 'America/Tijuana')
    mocks.fetchAll.mockResolvedValue(answers({ total_cents: 0, elapsed_from: '2027-01-01', elapsed_to: '2026-12-31' }))
    const { result } = renderHook(() => useEquilibrium({ clinicId: 'clinic-1' }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.data).toMatchObject({ actualDaysWorked: 0, totalWorkDaysInPeriod: 20, remainingWorkingDays: 20 })
    vi.unstubAllEnvs()
  })

  it('uses the goal that the person saved only in its own page', async () => {
    const time = { work_days: 20, monthly_goal_cents: 5000000 }
    mocks.fetchAll.mockResolvedValue(answers({ total_cents: 500000, active_from: '2026-12-01' }, time))
    const page = renderHook(() => useEquilibrium({ clinicId: 'clinic-1' }))
    const dashboard = renderHook(() => useEquilibrium(december))
    await waitFor(() => expect(page.result.current.loading || dashboard.result.current.loading).toBe(false))

    expect(page.result.current.data.monthlyTargetCents).toBe(5000000)
    expect(dashboard.result.current.data?.monthlyTargetCents).toBe(2400000)

    act(() => page.result.current.simulate({ manualMonthlyTargetPesos: null }))
    expect(page.result.current.data.monthlyTargetCents).toBe(2400000)
    act(() => page.result.current.resetSimulation())
    expect(page.result.current.data.monthlyTargetCents).toBe(5000000)
  })
})
