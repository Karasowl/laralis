import { describe, expect, it } from 'vitest'
import {
  buildAcquisitionView,
  buildCacView,
  cacChartTop,
  campaignsOfPeriod,
  compareCampaigns,
  isLonePoint,
} from './marketing-view'

const may = { from: '2026-05-01', to: '2026-05-20' }
const locale = 'es'
const may20 = { locale, now: new Date(2026, 4, 20, 12) }

const daily = (patients: number[]) => patients.map((count, index) => ({ month: `d${index + 1}`, patients: count }))

describe('buildAcquisitionView', () => {
  it('draws one point for each day of the period', () => {
    const view = buildAcquisitionView(daily(Array(20).fill(1)), may, may20)

    expect(view.unit).toBe('day')
    expect(view.points).toHaveLength(20)
    expect(view.points[19]).toEqual({ label: '20 may', patients: 1 })
    expect(view.average).toBe(1)
    expect(view.last).toBe(1)
  })

  it('knows that today is not over', () => {
    const toMay9 = { from: '2026-05-01', to: '2026-05-09' }
    const morning = buildAcquisitionView(daily([1, 1, 1, 1, 1, 1, 1, 1, 0]), toMay9, { locale, now: new Date(2026, 4, 9, 9) })

    expect(morning).toMatchObject({ last: 0, lastInProgress: true })
  })

  it('does not take a month that has just begun as a month with few patients', () => {
    const now = new Date(2026, 5, 2, 9)
    const months = [...Array(13).fill(20), 1].map((patients, index) => ({ month: `m${index}`, patients }))
    const view = buildAcquisitionView(months, { from: '2025-05-01', to: '2026-06-02' }, { locale, now })

    expect(view.unit).toBe('month')
    expect(view.average).toBeCloseTo(20, 0)
    expect(view).toMatchObject({ last: 1, lastInProgress: true })
  })

  it('does not count the weeks that the period cuts as whole weeks', () => {
    // From a Friday to a Monday: 3 days, nine whole weeks and one day, one patient a day
    const weeks = [3, ...Array(9).fill(7), 1].map((patients, index) => ({ month: `w${index}`, patients }))
    const view = buildAcquisitionView(weeks, { from: '2026-03-13', to: '2026-05-18' }, { locale, now: new Date(2026, 4, 30) })

    expect(view.unit).toBe('week')
    expect(view.average).toBeCloseTo(7)
    expect(view.lastInProgress).toBe(false)
  })

  it('keeps a projection of zero as projection and joins it to the last real month', () => {
    const data = [
      ...Array.from({ length: 13 }, (_, index) => ({ month: `m${index}`, patients: index })),
      { month: 'Ene 2027', patients: 0, projection: 0 },
    ]
    const view = buildAcquisitionView(data, { from: '2025-05-01', to: '2026-05-20' }, may20)

    expect(view.unit).toBe('month')
    expect(view.points[12]).toEqual({ label: 'may 2026', patients: 12, projection: 12 })
    expect(view.points[13]).toEqual({ label: 'jun 2026', projection: 0 })
    expect(view.hasProjection).toBe(true)
  })

  it('writes the dates in the language of the screen', () => {
    const view = buildAcquisitionView(daily(Array(20).fill(0)), may, { ...may20, locale: 'en' })

    expect(view.points[0].label).toBe('May 1')
  })

  it('reads the points of a route that already starts all time at the first record', () => {
    const range = { from: '2000-01-01', to: '2026-05-20' }
    const view = buildAcquisitionView(daily([...Array(9).fill(1), 0]), range, { ...may20, allTime: true, unit: 'day' })

    expect(view.unit).toBe('day')
    expect(view.points.map((point) => point.label)).toEqual([
      '11 may', '12 may', '13 may', '14 may', '15 may', '16 may', '17 may', '18 may', '19 may', '20 may',
    ])
  })

  it('starts all time at the first patient, not at the first year of the calendar', () => {
    const data = Array.from({ length: 18 }, (_, index) => ({ month: '', patients: index === 16 ? 3 : index === 17 ? 1 : 0 }))
    const view = buildAcquisitionView(data, { from: '2024-12-01', to: '2026-05-20' }, { ...may20, allTime: true })

    expect(view.points.map((point) => point.label)).toEqual(['abr 2026', 'may 2026'])
    // 4 patients in a month and 20 of the 31 days of the next one
    expect(view.average).toBeCloseTo(4 / (1 + 20 / 31))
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
    expect(view.points.map((point) => point.cacCents)).toEqual([null, 660000, 220000])
    expect(view.cacCents).toBe(220000)
    expect(view.spendCents).toBe(660000)
    expect(view.newPatients).toBe(3)
  })

  it('has no cost in a month without spending, instead of the best one of all', () => {
    const trend = [
      { month: 'Abr 2026', period: '2026-04-01', expensesCents: 0, newPatients: 9 },
      { month: 'May 2026', period: '2026-05-01', expensesCents: 3000, newPatients: 1 },
    ]
    const view = buildCacView(trend, { from: '2025-04-01', to: '2026-05-20' }, may20)
    expect(view.points.map((point) => point.cacCents)).toEqual([null, 3000])
    expect(buildCacView(trend.slice(0, 1), { from: '2025-04-01', to: '2026-04-30' }, may20).cacCents).toBeNull()
  })

  it('has no cost while nobody new came, instead of a cost of zero', () => {
    const view = buildCacView([bucket(1, 660000, 0), bucket(2, 0, 0)], may, may20)

    expect(view.points.map((point) => point.cacCents)).toEqual([null, null])
    expect(view.cacCents).toBeNull()
  })

  it('shows each month on its own when the range is longer than a year', () => {
    const trend = [
      { month: 'Abr 2026', period: '2026-04-01', expensesCents: 1000, newPatients: 1 },
      { month: 'May 2026', period: '2026-05-01', expensesCents: 3000, newPatients: 1 },
    ]
    const view = buildCacView(trend, { from: '2025-04-01', to: '2026-05-20' }, may20)

    expect(view.accumulated).toBe(false)
    expect(view.points.map((point) => point.cacCents)).toEqual([1000, 3000])
    expect(view.cacCents).toBe(2000)
  })

  it('starts all time at the first month with spending or patients', () => {
    const quiet = { month: 'Abr 2026', period: '2026-04-01', expensesCents: 0, newPatients: 0 }
    const first = { month: 'May 2026', period: '2026-05-01', expensesCents: 1000, newPatients: 0 }
    const view = buildCacView([quiet, first], { from: '2020-01-01', to: '2026-05-20' }, { ...may20, allTime: true })

    expect(view.points).toEqual([{ label: 'may', cacCents: null }])
  })

  it('counts what was spent before the first patient, which the route may leave out', () => {
    // $6,600 on the 5th and nobody new until the 18th
    const view = buildCacView([bucket(18, 0, 1), bucket(19, 0, 0), bucket(20, 0, 2)], may, { ...may20, spentCents: 660000 })

    expect(view.points).toEqual([
      { label: '18 may', cacCents: 660000 },
      { label: '19 may', cacCents: 660000 },
      { label: '20 may', cacCents: 220000 },
    ])
    expect(view).toMatchObject({ spendCents: 660000, newPatients: 3, cacCents: 220000 })
  })

  it('does not charge the first month with what was spent on the ones before', () => {
    const trend = [
      { month: 'Abr 2026', period: '2026-04-01', expensesCents: 1000, newPatients: 1 },
      { month: 'May 2026', period: '2026-05-01', expensesCents: 3000, newPatients: 1 },
    ]
    const range = { from: '2000-01-01', to: '2026-05-20' }
    const view = buildCacView(trend, range, { ...may20, allTime: true, unit: 'month', spentCents: 6000 })

    expect(view.points.map((point) => point.cacCents)).toEqual([1000, 3000])
    expect(view).toMatchObject({ spendCents: 6000, cacCents: 3000 })
  })
})

describe('isLonePoint', () => {
  it('finds the months with a cost that have none beside them, which the line cannot draw', () => {
    const months = [300, null, 200, null, 100, 150, null, 250].map((cacCents) => ({ label: '', cacCents }))
    const alone = months.filter((_, index) => isLonePoint(months, index))

    expect(alone.map((month) => month.cacCents)).toEqual([300, 200, 250])
  })
})

describe('cacChartTop', () => {
  const points = [300_00, null, 120_00].map((cacCents) => ({ label: '', cacCents }))

  it('goes over the most expensive point and over the average, whichever is higher', () => {
    expect(cacChartTop(points, 190_00)).toBe(345_00)
    expect(cacChartTop(points, 400_00)).toBe(460_00)
  })
})

const campaign = (id: string, investmentCents: number, revenueCents: number) => ({
  id,
  name: id,
  status: 'active',
  investmentCents,
  revenueCents,
  patientsCount: 1,
  roi: investmentCents > 0 ? ((revenueCents - investmentCents) / investmentCents) * 100 : null,
})

describe('campaigns', () => {
  it('keeps a finished one in the periods where it had results', () => {
    const finished = { ...campaign('Mayo', 300000, 750000), status: 'archived' }
    const older = { ...campaign('Abril', 0, 0), status: 'archived', patientsCount: 0 }
    const running = { ...campaign('Junio', 0, 0), patientsCount: 0 }

    expect(campaignsOfPeriod([finished, older, running]).map(({ id }) => id)).toEqual(['Mayo', 'Junio'])
  })

  it('names a best and a worst one only when there are two different results', () => {
    const good = campaign('A', 100, 400)
    const bad = campaign('B', 100, 50)

    expect(compareCampaigns([bad, good, campaign('C', 0, 900)])).toMatchObject({ best: { id: 'A' }, worst: { id: 'B' } })
    expect(compareCampaigns([good])).toBeNull()
    expect(compareCampaigns([good, { ...good, id: 'D' }])).toBeNull()
  })
})
