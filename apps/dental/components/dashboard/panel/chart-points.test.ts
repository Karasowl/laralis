import { describe, expect, it } from 'vitest'
import { labelPoints, skipEmptyStart } from './chart-points'

const points = (count: number) => Array.from({ length: count }, (_, index) => ({ month: `r${index}`, value: index }))
const names = (list: { month: string }[]) => list.map((point) => point.month)

describe('labelPoints', () => {
  const may = { from: '2026-05-01', to: '2026-05-31' }

  it('names each day in the language of the screen', () => {
    const spanish = labelPoints(points(31), may, 'day', 'es')
    expect(names(spanish).slice(0, 2)).toEqual(['1 may', '2 may'])
    expect(spanish[30]).toEqual({ month: '31 may', value: 30 })
    expect(names(labelPoints(points(31), may, 'day', 'en'))[0]).toBe('May 1')
  })

  it('names the days that a week and a half month add up, without leaving the period', () => {
    expect(names(labelPoints(points(5), may, 'week', 'es'))).toEqual(['1–3 may', '4–10 may', '11–17 may', '18–24 may', '25–31 may'])
    expect(names(labelPoints(points(2), may, 'biweek', 'es'))).toEqual(['1–15 may', '16–31 may'])
  })

  it('leaves out the half months that the period does not touch, which come at zero', () => {
    const inHalves = (count: number, from: string, to: string) => labelPoints(points(count), { from, to }, 'biweek', 'es')

    expect(inHalves(2, '2026-05-01', '2026-05-15')).toEqual([{ month: '1–15 may', value: 0 }])
    expect(inHalves(2, '2026-05-20', '2026-05-24')).toEqual([{ month: '20–24 may', value: 1 }])
    expect(inHalves(2, '2026-05-10', '2026-05-16')).toEqual([{ month: '10–15 may', value: 0 }, { month: '16 may', value: 1 }])

    const months = inHalves(8, '2026-02-20', '2026-05-10')
    expect(names(months)).toEqual(['20–28 feb', '1–15 mar', '16–31 mar', '1–15 abr', '16–30 abr', '1–10 may'])
    expect(months.map((point) => point.value)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('reads a route that already sends only the half months of the period', () => {
    const half = labelPoints(points(1), { from: '2026-05-10', to: '2026-05-14' }, 'biweek', 'es')
    expect(half).toEqual([{ month: '10–14 may', value: 0 }])
  })

  it('adds the year only when two points would read the same', () => {
    const newYear = { from: '2025-11-01', to: '2026-02-28' }
    const longer = { from: '2025-05-01', to: '2026-05-31' }
    expect(names(labelPoints(points(4), newYear, 'month', 'es'))).toEqual(['nov', 'dic', 'ene', 'feb'])
    expect(names(labelPoints(points(13), longer, 'month', 'es'))[12]).toBe('may 2026')
  })

  it('counts from the end when the route leaves out what came before the first record', () => {
    expect(names(labelPoints(points(3), may, 'day', 'es'))).toEqual(['29 may', '30 may', '31 may'])
    expect(names(labelPoints(points(2), may, 'week', 'es'))).toEqual(['18–24 may', '25–31 may'])
    expect(names(labelPoints(points(2), { from: '2000-01-01', to: '2026-05-20' }, 'month', 'es'))).toEqual(['abr', 'may'])
  })

  it('keeps the names of the route when it sends more points', () => {
    expect(names(labelPoints(points(32), may, 'day', 'es'))[0]).toBe('r0')
  })

  it('names the latest halves when the route leaves out what came before the first record', () => {
    expect(names(labelPoints(points(1), may, 'biweek', 'es'))).toEqual(['16–31 may'])
    expect(names(labelPoints(points(0), may, 'biweek', 'es'))).toEqual([])
  })
})

describe('skipEmptyStart', () => {
  it('starts at the first point with something', () => {
    expect(names(skipEmptyStart(points(4), (point) => point.value > 1))).toEqual(['r2', 'r3'])
  })

  it('leaves the points alone when all of them are empty', () => {
    expect(skipEmptyStart(points(4), () => false)).toHaveLength(4)
  })
})
