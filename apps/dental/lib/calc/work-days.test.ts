import { describe, expect, it } from 'vitest'
import type { WorkSchedule } from './time-settings'
import { countWorkDays } from './work-days'

const DECEMBER = { from: '2026-12-01', to: '2026-12-31' }
const schedule: WorkSchedule = { workDaysPerMonth: 22, hoursPerDay: 8, productivity: 0.8, weekdays: null }
const weekdays = {
  manual: { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false },
  detected: null,
  useHistorical: false,
}

describe('countWorkDays', () => {
  it('uses the chosen week, or the days per month without one', () => {
    expect(countWorkDays(DECEMBER, [], { ...schedule, weekdays })).toBe(23)
    expect(countWorkDays(DECEMBER, [], schedule)).toBe(22)
    expect(countWorkDays(DECEMBER, [], null)).toBe(20)
  })

  it('counts the days that the clinic worked outside its schedule', () => {
    const week = { from: '2026-12-07', to: '2026-12-13' }
    const worked = ['07', '08', '09', '10', '11', '12', '13', '13'].map((day) => `2026-12-${day}`)
    expect(countWorkDays(week, worked, { ...schedule, weekdays })).toBe(7)
  })

  it('never divides by zero', () => {
    expect(countWorkDays({ from: '2026-12-01', to: '2026-11-30' }, [], schedule)).toBe(1)
  })
})
