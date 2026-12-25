import { describe, expect, it } from 'vitest'
import {
  addCalendarDays,
  getClinicNow,
  getClinicToday,
  getWeekday,
  isCalendarDate,
  minutesToTime,
  minutesUntil,
  timeToMinutes,
} from './clinic-time'

describe('clinic clock', () => {
  it('keeps the clinic day when UTC is already tomorrow', () => {
    // 19:30 in Mexico City on the 23rd
    const evening = new Date('2026-12-24T01:30:00Z')
    expect(getClinicToday(evening)).toBe('2026-12-23')
    expect(getClinicNow(evening)).toEqual({ date: '2026-12-23', minutes: 19 * 60 + 30 })
  })

  it('reads midnight as minute zero of the new day', () => {
    expect(getClinicNow(new Date('2027-01-01T06:00:00Z'))).toEqual({ date: '2027-01-01', minutes: 0 })
  })

  it('accepts real times only', () => {
    expect(timeToMinutes('09:05')).toBe(545)
    expect(timeToMinutes('09:05:30')).toBe(545)
    expect(timeToMinutes('00:00')).toBe(0)
    expect(timeToMinutes('99:99')).toBeNull()
    expect(timeToMinutes('24:00')).toBeNull()
    expect(timeToMinutes('9:05')).toBeNull()
    expect(timeToMinutes('')).toBeNull()
    expect(timeToMinutes(null)).toBeNull()
  })

  it('writes minutes back as a time', () => {
    expect(minutesToTime(545)).toBe('09:05')
    expect(minutesToTime(0)).toBe('00:00')
    // Past midnight it is an hour of the next day
    expect(minutesToTime(27 * 60)).toBe('03:00')
  })

  it('accepts days that exist only', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true)
    expect(isCalendarDate('2026-02-30')).toBe(false)
    expect(isCalendarDate('2026-13-45')).toBe(false)
    expect(isCalendarDate('hoy')).toBe(false)
    expect(isCalendarDate(undefined)).toBe(false)
  })

  it('refuses the years that a slip on the keyboard makes', () => {
    expect(isCalendarDate('0026-12-23')).toBe(false)
    expect(isCalendarDate('0202-12-23')).toBe(false)
    expect(isCalendarDate('2206-12-23')).toBe(false)
    expect(isCalendarDate('20266-12-23')).toBe(false)
    expect(isCalendarDate('1938-05-10')).toBe(true)
  })

  it('moves across months and years', () => {
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addCalendarDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('names the weekday without depending on the server zone', () => {
    expect(getWeekday('2026-12-23')).toBe('wednesday')
    expect(getWeekday('2026-12-27')).toBe('sunday')
  })

  it('measures the distance between two moments', () => {
    const now = { date: '2026-12-23', minutes: 23 * 60 }
    expect(minutesUntil(now, { date: '2026-12-24', minutes: 60 })).toBe(120)
    expect(minutesUntil(now, { date: '2026-12-23', minutes: 22 * 60 })).toBe(-60)
  })
})
