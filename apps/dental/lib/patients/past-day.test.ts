import { describe, expect, it } from 'vitest'
import { canHaveHappened, isOverAYearOld, isPastDay } from './past-day'

const TODAY = '2026-12-24'

describe('a day of something that already happened', () => {
  it('is today or before', () => {
    expect(isPastDay('2026-12-24', TODAY)).toBe(true)
    expect(isPastDay('2025-01-31', TODAY)).toBe(true)
    expect(isPastDay('2026-12-25', TODAY)).toBe(false)
  })

  it.each(['', null, undefined, '2026-02-30', '0026-12-24', 'ayer'])('has to exist: %j', (day) => {
    expect(isPastDay(day, TODAY)).toBe(false)
    expect(canHaveHappened(day, TODAY)).toBe(false)
  })

  it('can be tomorrow for the server, which is today further east', () => {
    expect(canHaveHappened('2026-12-25', TODAY)).toBe(true)
    expect(canHaveHappened('2026-12-26', TODAY)).toBe(false)
  })
})

describe('more than a year ago', () => {
  it('counts from the same day of last year', () => {
    expect(isOverAYearOld('2025-12-24', TODAY)).toBe(false)
    expect(isOverAYearOld('2025-12-23', TODAY)).toBe(true)
    expect(isOverAYearOld('2027-02-27', '2028-02-29')).toBe(true)
    expect(isOverAYearOld('2027-03-01', '2028-02-29')).toBe(false)
  })

  it('says nothing while the year is being typed', () => {
    for (const day of ['0002-12-24', '0202-12-24', '']) expect(isOverAYearOld(day, TODAY)).toBe(false)
  })
})
