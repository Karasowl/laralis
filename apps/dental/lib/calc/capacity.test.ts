import { describe, expect, it } from 'vitest'
import { productiveMinutesPerDay } from './capacity'
import { readWorkSchedule } from './time-settings'

const minutesOf = (row: Parameters<typeof readWorkSchedule>[0]) => productiveMinutesPerDay(readWorkSchedule(row))

describe('productiveMinutesPerDay', () => {
  it('takes the productive part of the hours that the clinic opens', () => {
    // 8 hours at 80% are 6 hours and 24 minutes. It is stored as 0.8 or as 80
    expect(minutesOf({ hours_per_day: 8, real_pct: 0.8 })).toBeCloseTo(384)
    expect(minutesOf({ hours_per_day: 8, real_hours_percentage: 80 })).toBeCloseTo(384)
    expect(minutesOf({ hours_per_day: 8, real_pct: 1 })).toBe(480)
  })

  it('counts the whole day in old settings that never got a percentage', () => {
    expect(minutesOf({ hours_per_day: 8 })).toBe(480)
  })

  it('has no time to fill until the clinic saves its hours', () => {
    expect(minutesOf(null)).toBe(0)
    expect(minutesOf({ real_pct: 0.8 })).toBe(0)
  })
})
