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
    expect(names(labelPoints(points(2), { from: '2026-02-10', to: '2026-02-12' }, 'biweek', 'es'))).toEqual(['1–15 feb', '16–28 feb'])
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

  it('keeps the names of the route when it sends more points, or halves of a month that it cut', () => {
    expect(names(labelPoints(points(32), may, 'day', 'es'))[0]).toBe('r0')
    expect(names(labelPoints(points(1), may, 'biweek', 'es'))).toEqual(['r0'])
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
