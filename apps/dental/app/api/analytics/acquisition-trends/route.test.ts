import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app'
import { GET } from './route'

const visits = (dates: string[], status = 'completed') => dates.map((treatment_date, index) => ({
  id: `${status}-${treatment_date}-${index}`,
  clinic_id: CENTRO,
  patient_id: `${status}-${treatment_date}-${index}`,
  treatment_date,
  price_cents: 100000,
  status,
}))

const trendOf = async (startDate: string, endDate: string) =>
  (await call(GET, `/api/analytics/acquisition-trends?startDate=${startDate}&endDate=${endDate}`)).body

describe('GET /api/analytics/acquisition-trends', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
    app.reset({
      treatments: [
        ...visits(['2026-11-03', '2026-11-10', '2026-11-20', '2026-11-24', '2026-11-28']),
        ...visits(['2026-12-02', '2026-12-04', '2026-12-10', '2026-12-15', '2026-12-18', '2026-12-24']),
        // Booked and never came
        ...visits(['2026-12-09'], 'scheduled'),
      ],
    })
    await app.signIn(ANA, CENTRO)
  })
  afterEach(() => { vi.useRealTimers() })

  it('compares the new patients of this month with the same days of the month before', async () => {
    const trend = await trendOf('2026-12-01', '2026-12-31')

    expect(trend.growth).toEqual({
      current: { from: '2026-12-01', to: '2026-12-24' },
      previous: { from: '2026-11-01', to: '2026-11-24' },
      change: 50,
    })
    // The points still end today
    expect(trend.data).toHaveLength(24)
  })

  it('has no period before all time', async () => {
    expect((await trendOf('2000-01-01', '2026-12-24')).growth).toBeNull()
  })
})
