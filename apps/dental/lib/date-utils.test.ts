import { describe, expect, it } from 'vitest'
import { clinicToday, formatDateToISO, toClinicDateISO } from './date-utils'

describe('clinic calendar', () => {
  it('keeps the day of Mexico City when the server is already in the next one', () => {
    // 19:00 of the last day of November in Mexico City
    const evening = new Date('2026-12-01T01:00:00.000Z')
    expect(toClinicDateISO(evening)).toBe('2026-11-30')
    expect(formatDateToISO(clinicToday(evening))).toBe('2026-11-30')
  })

  it('cuts the day, the month and the year at midnight of the clinic', () => {
    expect(toClinicDateISO(new Date('2027-01-01T05:59:59.999Z'))).toBe('2026-12-31')
    expect(toClinicDateISO(new Date('2027-01-01T06:00:00.000Z'))).toBe('2027-01-01')
    expect(toClinicDateISO('2028-02-29T23:30:00.000Z')).toBe('2028-02-29')
  })

  it('does not move a date that has no time', () => {
    expect(toClinicDateISO('2026-05-01')).toBe('2026-05-01')
  })

  it('returns an empty date for an invalid timestamp', () => {
    expect(toClinicDateISO('not a date')).toBe('')
  })
})
