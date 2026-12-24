import { describe, expect, it } from 'vitest'
import { isUnusualProductivity, markedDaysThatDiffer, readWorkSchedule } from './time-settings'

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

describe('days a month and days of the week', () => {
  const week = (...open: string[]) => ({
    manual: Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => [day, open.includes(day)])),
    detected: null,
    useHistorical: false,
  }) as unknown as Parameters<typeof markedDaysThatDiffer>[1]
  const threeDays = week('monday', 'wednesday', 'friday')
  const fiveDays = week('monday', 'tuesday', 'wednesday', 'thursday', 'friday')

  it('says how many the marked days are when they are not the written ones', () => {
    expect(markedDaysThatDiffer(22, threeDays)).toBe(13)
    expect(markedDaysThatDiffer(13, fiveDays)).toBe(22)
  })

  it.each([20, 21, 22, 23, 24])('takes %i as Monday to Friday, because months and holidays change it', (written) => {
    expect(markedDaysThatDiffer(written, fiveDays)).toBeNull()
  })

  it('says nothing when there is nothing to compare', () => {
    expect(markedDaysThatDiffer(22, null)).toBeNull()
    expect(markedDaysThatDiffer(22, week())).toBeNull()
    for (const written of [0, NaN]) expect(markedDaysThatDiffer(written, threeDays)).toBeNull()
  })

  it('compares with the days that were found when the clinic uses them', () => {
    const pattern = { monday: 1, tuesday: 0, wednesday: 1, thursday: 0, friday: 0.9, saturday: 0.1, sunday: 0 }
    const found = { ...fiveDays!, useHistorical: true, detected: { pattern, confidence: 80, sampleSize: 30, lastUpdated: '2026-12-01' } }
    expect(markedDaysThatDiffer(22, found)).toBe(13)
    expect(markedDaysThatDiffer(22, { ...found, useHistorical: false })).toBeNull()
  })
})

describe('productivity that is almost always a mistake', () => {
  it.each([[10, true], [40, true], [49.9, true], [50, false], [80, false], [95, false], [96, true], [100, true], [0, false], [NaN, false]])(
    '%d%% → %s', (percent, unusual) => expect(isUnusualProductivity(percent)).toBe(unusual))
})
