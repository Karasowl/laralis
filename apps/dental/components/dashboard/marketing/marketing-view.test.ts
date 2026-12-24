import { describe, expect, it } from 'vitest'
import { buildAcquisitionView, buildCacView, compareCampaigns, totalCampaigns } from './marketing-view'

const may = { from: '2026-05-01', to: '2026-05-31' }
const locale = 'es'
const may20 = { locale, now: new Date(2026, 4, 20, 12) }

const daily = (patients: number[]) =>
  Array.from({ length: 31 }, (_, index) => ({ month: `d${index + 1}`, patients: patients[index] ?? 0 }))

describe('buildAcquisitionView', () => {
  it('leaves out the days that have not arrived instead of reading them as zero', () => {
    const view = buildAcquisitionView(daily(Array(20).fill(1)), may, may20)

    expect(view.unit).toBe('day')
    expect(view.points).toHaveLength(31)
    expect(view.points[19]).toEqual({ label: '20 may', patients: 1 })
    expect(view.points[20]).toEqual({ label: '21 may' })
    expect(view.average).toBe(1)
    expect(view.last).toBe(1)
    expect(view.change).toBe(0)
  })

  it('compares the two halves, so one quiet day does not read as a decline', () => {
    const view = buildAcquisitionView(daily([...Array(10).fill(2), ...Array(9).fill(3), 0]), may, may20)

    expect(view.last).toBe(0)
    expect(view.change).toBe(35)
  })

  it('gives no growth without a base or with too little time', () => {
    const noBase = buildAcquisitionView(daily([...Array(10).fill(0), ...Array(10).fill(1)]), may, may20)
    const tooSoon = buildAcquisitionView(daily([3, 1, 2]), may, { locale, now: new Date(2026, 4, 3, 12) })

    expect(noBase.change).toBeNull()
    expect(tooSoon.change).toBeNull()
  })

  it('keeps a projection of zero as projection and joins it to the last real month', () => {
    const data = [
      ...Array.from({ length: 13 }, (_, index) => ({ month: `m${index}`, patients: index })),
      { month: 'Ene 2027', patients: 0, projection: 0 },
    ]
    const view = buildAcquisitionView(data, { from: '2025-05-01', to: '2026-05-31' }, may20)

    expect(view.unit).toBe('month')
    expect(view.points[12]).toEqual({ label: 'may 2026', patients: 12, projection: 12 })
    expect(view.points[13]).toEqual({ label: 'jun 2026', projection: 0 })
    expect(view.hasProjection).toBe(true)
  })

  it('writes the dates in the language of the screen', () => {
    const view = buildAcquisitionView(daily([]), may, { ...may20, locale: 'en' })

    expect(view.points[0].label).toBe('May 1')
  })

  it('starts all time at the first patient, not at the first year of the calendar', () => {
    const data = Array.from({ length: 18 }, (_, index) => ({ month: '', patients: index === 16 ? 3 : index === 17 ? 1 : 0 }))
    const view = buildAcquisitionView(data, { from: '2024-12-01', to: '2026-05-20' }, { ...may20, allTime: true })

    expect(view.points.map((point) => point.label)).toEqual(['abr 2026', 'may 2026'])
    expect(view.average).toBe(2)
  })
})

const bucket = (day: number, expensesCents: number, newPatients: number) => ({
  month: `d${day}`,
  period: `2026-05-${String(day).padStart(2, '0')}`,
  expensesCents,
  newPatients,
})

describe('buildCacView', () => {
  it('accumulates by day and ends on the same cost as the summary card', () => {
    const view = buildCacView([bucket(1, 0, 1), bucket(2, 660000, 0), bucket(3, 0, 2)], may, may20)

    expect(view.accumulated).toBe(true)
    expect(view.points.map((point) => point.cacCents)).toEqual([0, 660000, 220000])
    expect(view.cacCents).toBe(220000)
    expect(view.spendCents).toBe(660000)
    expect(view.newPatients).toBe(3)
  })

  it('has no cost while nobody new came, instead of a cost of zero', () => {
    const view = buildCacView([bucket(1, 660000, 0), bucket(2, 0, 0)], may, may20)

    expect(view.points.map((point) => point.cacCents)).toEqual([null, null])
    expect(view.cacCents).toBeNull()
  })

  it('stops the line today but keeps what is already registered ahead', () => {
    const quiet = buildCacView([bucket(19, 1000, 1), bucket(20, 0, 1), bucket(21, 0, 0)], may, may20)
    const scheduled = buildCacView([bucket(19, 1000, 1), bucket(21, 1000, 0), bucket(22, 0, 0)], may, may20)

    expect(quiet.points.map((point) => point.cacCents)).toEqual([1000, 500, null])
    expect(scheduled.points.map((point) => point.cacCents)).toEqual([1000, 2000, null])
    expect(scheduled.cacCents).toBe(2000)
  })

  it('shows each month on its own when the range is longer than a year', () => {
    const trend = [
      { month: 'Abr 2026', period: '2026-04-01', expensesCents: 1000, newPatients: 1 },
      { month: 'May 2026', period: '2026-05-01', expensesCents: 3000, newPatients: 1 },
    ]
    const view = buildCacView(trend, { from: '2025-04-01', to: '2026-05-31' }, may20)

    expect(view.accumulated).toBe(false)
    expect(view.points.map((point) => point.cacCents)).toEqual([1000, 3000])
    expect(view.cacCents).toBe(2000)
  })

  it('starts all time at the first month with spending or patients', () => {
    const quiet = { month: 'Mar 2026', period: '2026-03-01', expensesCents: 0, newPatients: 0 }
    const first = { month: 'Abr 2026', period: '2026-04-01', expensesCents: 1000, newPatients: 0 }
    const view = buildCacView([quiet, first], { from: '2020-01-01', to: '2026-05-20' }, { ...may20, allTime: true })

    expect(view.points).toEqual([{ label: 'Abr 2026', cacCents: null }])
  })
})

const campaign = (id: string, investmentCents: number, revenueCents: number) => ({
  id,
  name: id,
  investmentCents,
  revenueCents,
  patientsCount: 1,
  roi: investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null,
})

describe('campaigns', () => {
  it('uses the money of the campaigns for both the return and the pesos per peso', () => {
    const totals = totalCampaigns([campaign('Meta', 660000, 6300000)])

    expect(totals.roi).toBeCloseTo(854.5, 1)
    expect(totals.roas).toBeCloseTo(9.5, 1)
    expect(totalCampaigns([campaign('Recomendados', 0, 500000)])).toMatchObject({ roi: null, roas: null })
  })

  it('names a best and a worst one only when there are two different results', () => {
    const good = campaign('A', 100, 400)
    const bad = campaign('B', 100, 50)

    expect(compareCampaigns([bad, good, campaign('C', 0, 900)])).toMatchObject({ best: { id: 'A' }, worst: { id: 'B' } })
    expect(compareCampaigns([good])).toBeNull()
    expect(compareCampaigns([good, { ...good, id: 'D' }])).toBeNull()
  })
})
