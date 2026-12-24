import { describe, expect, it } from 'vitest'
import { readWorkSchedule } from './time-settings'

describe('readWorkSchedule', () => {
  it('uses the same field as the time screen when both names are stored', () => {
    expect(readWorkSchedule({ work_days: 6, working_days_per_month: 26, hours_per_day: 8, real_pct: 0.5, real_hours_percentage: 0.75 }))
      .toEqual({ workDaysPerMonth: 26, hoursPerDay: 8, productivity: 0.75, weekdays: null })
  })

  it('reads rows with only the short names and productivity as a percentage', () => {
    expect(readWorkSchedule({ work_days: 20, hours_per_day: 7, real_pct: 80 }))
      .toEqual({ workDaysPerMonth: 20, hoursPerDay: 7, productivity: 0.8, weekdays: null })
  })

  it('leaves out the week that a migration put in the old rows, and keeps the one somebody chose', () => {
    const manual = { monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: true, sunday: false }
    const old = { work_days: 18, hours_per_day: 8, real_pct: 80, working_days_config: { manual, detected: null, useHistorical: true } }
    expect(readWorkSchedule(old)).toMatchObject({ workDaysPerMonth: 18, weekdays: null })
    expect(readWorkSchedule({ ...old, working_days_per_month: 18 })?.weekdays).toEqual(old.working_days_config)
  })

  it('answers null without settings', () => {
    expect(readWorkSchedule(null)).toBeNull()
  })
})
