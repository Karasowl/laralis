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
  it('fills the open hours and never ends after closing', () => {
    const slots = buildBookingSlots(rules, { date: '2026-12-28', durationMinutes: 45, busy: [] }, now)
    expect(slots.map((slot) => slot.time)).toEqual(['09:00', '09:45', '10:30', '11:15'])
    expect(slots.every((slot) => slot.available)).toBe(true)
  })

  it('leaves the gap the clinic asked for between slots', () => {
    const slots = buildBookingSlots(
      { ...rules, buffer_minutes: 15 },
      { date: '2026-12-28', durationMinutes: 45, busy: [] },
      now
    )
    expect(slots.map((slot) => slot.time)).toEqual(['09:00', '10:00', '11:00'])
  })

  it('hides a long slot that covers a short appointment', () => {
    const slots = buildBookingSlots(
      rules,
      { date: '2026-12-28', durationMinutes: 60, busy: [{ start: 9 * 60 + 15, end: 9 * 60 + 30 }] },
      now
    )
    expect(free(slots)).toEqual(['10:00', '11:00'])
  })

  it('keeps the slot that starts when another appointment ends', () => {
    const slots = buildBookingSlots(
      rules,
      { date: '2026-12-28', durationMinutes: 60, busy: [{ start: 540, end: 600 }] },
      now
    )
    expect(free(slots)).toEqual(['10:00', '11:00'])
  })

  it('counts the minimum notice from the clinic clock', () => {
    const slots = buildBookingSlots(rules, { date: '2026-12-23', durationMinutes: 60, busy: [] }, now)
    expect(free(slots)).toEqual(['13:00', '14:00', '15:00', '16:00', '17:00'])
  })

  it('applies a notice of one day or more to the next days too', () => {
    const slots = buildBookingSlots(
      { ...rules, min_advance_hours: 24 * 5 },
      { date: '2026-12-28', durationMinutes: 60, busy: [] },
      now
    )
    // 28th at 10:15 is exactly five days away
    expect(free(slots)).toEqual(['11:00'])
  })

  it('accepts a notice of zero hours', () => {
    const slots = buildBookingSlots(
      { ...rules, min_advance_hours: 0 },
      { date: '2026-12-23', durationMinutes: 60, busy: [] },
      now
    )
    expect(free(slots)[0]).toBe('11:00')
  })

  it('has nothing to offer on a closed day', () => {
    expect(buildBookingSlots(rules, { date: '2026-12-27', durationMinutes: 30, busy: [] }, now)).toEqual([])
    expect(buildBookingSlots({}, { date: '2026-12-28', durationMinutes: 30, busy: [] }, now)).toEqual([])
  })
})

describe('booking request rules', () => {
  const ask = (date: string, time: string, durationMinutes = 60, custom = rules) =>
    getBookingTimeProblem(custom, { date, time, durationMinutes }, now)

  it('accepts every time the list offers', () => {
    const slots = buildBookingSlots(rules, { date: '2026-12-23', durationMinutes: 60, busy: [] }, now)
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
