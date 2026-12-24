import { describe, expect, it } from 'vitest'
import {
  buildBookingSlots,
  getBookingDateProblem,
  getBookingTimeProblem,
  type BookingRules,
} from './booking-rules'

const rules: BookingRules = {
  max_advance_days: 30,
  min_advance_hours: 2,
  buffer_minutes: 0,
  working_hours: {
    monday: { start: '09:00', end: '12:00' },
    wednesday: { start: '09:00', end: '18:00' },
    sunday: null,
  },
}

// Wednesday, 10:15 in the clinic
const now = { date: '2026-12-23', minutes: 10 * 60 + 15 }
const free = (slots: Array<{ time: string; available: boolean }>) =>
  slots.filter((slot) => slot.available).map((slot) => slot.time)

describe('booking slots', () => {
  const at = (hour: number, minutes = 0) => hour * 60 + minutes
  const monday = '2026-12-28'

  it('offers the open hours every 15 minutes and never ends after closing', () => {
    const slots = buildBookingSlots(rules, { date: monday, durationMinutes: 45 }, now)

    expect(slots.map((slot) => slot.time)).toEqual([
      '09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00', '11:15',
    ])
    expect(slots.every((slot) => slot.available)).toBe(true)
  })

  it('offers the time when an appointment ends, although it is not a whole number of appointments from the opening', () => {
    const busy = { appointments: [{ start: at(10), end: at(10, 45) }], blocked: [] }
    const slots = buildBookingSlots(rules, { date: monday, durationMinutes: 45, busy }, now)

    expect(free(slots)).toEqual(['09:00', '09:15', '10:45', '11:00', '11:15'])
    expect(slots.find((slot) => slot.time === '10:00')).toEqual({ time: '10:00', available: false })
  })

  it('hides a long one that covers a short appointment', () => {
    const busy = { appointments: [{ start: at(9, 15), end: at(9, 30) }], blocked: [] }
    const slots = buildBookingSlots(rules, { date: monday, durationMinutes: 60, busy }, now)

    expect(free(slots)).toEqual(['09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00'])
  })

  it('leaves the minutes that the clinic asked for before and after each appointment', () => {
    const busy = { appointments: [{ start: at(9, 45), end: at(10, 30) }], blocked: [] }
    const free30 = (buffer_minutes: number | null) =>
      free(buildBookingSlots({ ...rules, buffer_minutes }, { date: monday, durationMinutes: 30, busy }, now))

    expect(free30(null)).toEqual(['09:00', '09:15', '10:30', '10:45', '11:00', '11:15', '11:30'])
    expect(free30(15)).toEqual(['09:00', '10:45', '11:00', '11:15', '11:30'])
    expect(free30(20)).toEqual(['11:00', '11:15', '11:30'])
  })

  it('does not need them next to the hours that the clinic closed, nor to its opening and closing', () => {
    const busy = { appointments: [], blocked: [{ start: at(10), end: at(11) }] }
    const slots = buildBookingSlots({ ...rules, buffer_minutes: 30 }, { date: monday, durationMinutes: 60, busy }, now)

    expect(free(slots)).toEqual(['09:00', '11:00'])
  })

  it('counts the minimum notice from the clinic clock', () => {
    const slots = buildBookingSlots(rules, { date: '2026-12-23', durationMinutes: 60 }, now)
    expect(free(slots).slice(0, 3)).toEqual(['12:15', '12:30', '12:45'])
    expect(free(slots).at(-1)).toBe('17:00')
  })

  it('applies a notice of one day or more to the next days too', () => {
    const slots = buildBookingSlots({ ...rules, min_advance_hours: 24 * 5 }, { date: monday, durationMinutes: 60 }, now)
    // 28th at 10:15 is exactly five days away
    expect(free(slots)).toEqual(['10:15', '10:30', '10:45', '11:00'])
  })

  it('accepts a notice of zero hours', () => {
    const slots = buildBookingSlots({ ...rules, min_advance_hours: 0 }, { date: '2026-12-23', durationMinutes: 60 }, now)
    expect(free(slots)[0]).toBe('10:15')
  })

  it('has nothing to offer on a closed day', () => {
    expect(buildBookingSlots(rules, { date: '2026-12-27', durationMinutes: 30 }, now)).toEqual([])
    expect(buildBookingSlots({}, { date: monday, durationMinutes: 30 }, now)).toEqual([])
  })
})

describe('booking request rules', () => {
  const ask = (date: string, time: string, durationMinutes = 60, custom = rules) =>
    getBookingTimeProblem(custom, { date, time, durationMinutes }, now)

  it('accepts every time the list offers', () => {
    const slots = buildBookingSlots(rules, { date: '2026-12-23', durationMinutes: 60 }, now)
    for (const slot of slots) {
      expect(ask('2026-12-23', slot.time) === null, slot.time).toBe(slot.available)
    }
  })

  it('explains why a time is refused', () => {
    expect(ask('2026-12-23', '09:00')).toBe('past')
    expect(ask('2026-12-23', '11:00')).toBe('too_soon')
    expect(ask('2026-12-22', '11:00')).toBe('past')
    expect(ask('2027-01-25', '09:00')).toBe('too_far')
    expect(ask('2026-12-27', '11:00')).toBe('closed')
    expect(ask('2026-12-28', '03:00')).toBe('closed')
    expect(ask('2026-12-28', '11:30')).toBe('closed')
    expect(ask('2026-12-28', '99:99')).toBe('invalid')
    expect(ask('2026-13-45', '10:00')).toBe('invalid')
  })

  it('allows the last day of the window', () => {
    expect(getBookingDateProblem(rules, '2027-01-22', now)).toBeNull()
    expect(getBookingDateProblem(rules, '2027-01-23', now)).toBe('too_far')
    expect(getBookingDateProblem({ ...rules, max_advance_days: 0 }, '2026-12-23', now)).toBeNull()
    expect(getBookingDateProblem({ ...rules, max_advance_days: 0 }, '2026-12-24', now)).toBe('too_far')
  })
})
