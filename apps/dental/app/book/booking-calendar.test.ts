import { describe, expect, it } from 'vitest'
import {
  getBookingDateProblem,
  getBookingTimeProblem,
  type BookingRules,
} from '@/lib/calendar/booking-rules'
import { addCalendarDays, getClinicNow, minutesToTime } from '@/lib/calendar/clinic-time'
import {
  addMonths,
  formatCalendarDate,
  getMonthCells,
  getWeekdayNames,
  isBookableDay,
} from './booking-calendar'

const open = { start: '09:00', end: '17:00' }
const rules: BookingRules = {
  max_advance_days: 30,
  min_advance_hours: 2,
  slot_duration_minutes: 30,
  working_hours: { monday: open, tuesday: open, wednesday: open, thursday: open, friday: open, saturday: { start: '09:00', end: '13:00' }, sunday: null },
}

// Wednesday, 10:15 in the clinic
const now = { date: '2026-12-23', minutes: 10 * 60 + 15 }

describe('isBookableDay', () => {
  const ask = (date: string, custom: BookingRules = rules, minutes = 30, moment = now) =>
    isBookableDay(custom, date, minutes, moment)

  it('turns off the past, the closed days and what is too far away', () => {
    expect(ask('2026-12-22')).toBe(false)
    expect(ask('2026-12-23')).toBe(true)
    expect(ask('2026-12-27')).toBe(false)
    expect(ask('2027-01-22')).toBe(true)
    expect(ask('2027-01-25')).toBe(false)
  })

  it('turns off today when the notice the clinic asks for leaves no time', () => {
    expect(ask('2026-12-23', rules, 30, { date: '2026-12-23', minutes: 15 * 60 })).toBe(false)
    expect(ask('2026-12-24', { ...rules, min_advance_hours: 48 })).toBe(false)
    expect(ask('2026-12-25', { ...rules, min_advance_hours: 48 })).toBe(true)
  })

  it('turns off a day that is too short for the service', () => {
    expect(ask('2026-12-26', rules, 240)).toBe(true)
    expect(ask('2026-12-26', rules, 300)).toBe(false)
  })

  it('has no open day when the clinic has no hours', () => {
    expect(ask('2026-12-28', { ...rules, working_hours: null })).toBe(false)
  })

  // The calendar must never offer a day the server refuses whole, nor hide one it accepts
  it('agrees with the server on every day', () => {
    const configs: BookingRules[] = [rules, { ...rules, min_advance_hours: 72 }, { ...rules, max_advance_days: 0 }, {}]
    for (const config of configs) {
      for (let offset = -3; offset <= 40; offset += 1) {
        const date = addCalendarDays(now.date, offset)
        const accepted = Array.from({ length: 48 }, (_, index) => minutesToTime(index * 30)).some(
          (time) => getBookingTimeProblem(config, { date, time, durationMinutes: 30 }, now) === null
        )
        expect(ask(date, config), `${date} ${JSON.stringify(config)}`).toBe(accepted)
        if (ask(date, config)) expect(getBookingDateProblem(config, date, now)).toBeNull()
      }
    }
  })

  it('goes by the day of the clinic, also at night', () => {
    // 19:30 of the 23rd in Mexico, already the 24th in UTC
    const night = getClinicNow(new Date('2026-12-24T01:30:00Z'))
    expect(night.date).toBe('2026-12-23')
    expect(ask('2026-12-24', rules, 30, night)).toBe(true)
    expect(ask('2026-12-23', rules, 30, night)).toBe(false)
  })
})

describe('months', () => {
  it('leaves blanks until the weekday of the first day', () => {
    // 1 December 2026 is a Tuesday
    const december = getMonthCells('2026-12')
    expect(december.slice(0, 3)).toEqual([null, null, '2026-12-01'])
    expect(december.at(-1)).toBe('2026-12-31')
    expect(december).toHaveLength(33)
  })

  it('knows how long February is', () => {
    expect(getMonthCells('2027-02').at(-1)).toBe('2027-02-28')
    expect(getMonthCells('2028-02').at(-1)).toBe('2028-02-29')
  })

  it('crosses the year in both directions', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
    expect(addMonths('2026-12', 12)).toBe('2027-12')
  })
})

describe('words for the dates', () => {
  it('writes the day that was chosen, in the language of the page', () => {
    const long = { weekday: 'long', day: 'numeric', month: 'long' } as const
    expect(formatCalendarDate('2026-12-28', 'es', long)).toBe('lunes, 28 de diciembre')
    expect(formatCalendarDate('2026-12-28', 'en', long)).toBe('Monday, December 28')
  })

  it('names the week from Sunday', () => {
    expect(getWeekdayNames('en')).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
    expect(getWeekdayNames('es')).toEqual(['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'])
  })
})
