import { describe, expect, it } from 'vitest'
import {
  checkConflicts,
  holdsSlot,
  lostSlotRace,
  onlineRequestId,
  type Appointment,
} from './conflict-detection'

const appointment = (id: string, time: string | null, minutes = 60, extra: Partial<Appointment> = {}) => ({
  id,
  treatment_date: '2027-03-01',
  treatment_time: time,
  duration_minutes: minutes,
  ...extra,
})

describe('checkConflicts', () => {
  const existing = [appointment('ten', '10:00')]
  const ask = (time: string, minutes: number, excludeId?: string) =>
    checkConflicts({ date: '2027-03-01', time, duration_minutes: minutes }, existing, excludeId).hasConflict

  it('finds appointments that overlap without starting at the same time', () => {
    expect(ask('10:30', 60)).toBe(true)
    expect(ask('09:30', 60)).toBe(true)
    expect(ask('10:15', 15)).toBe(true)
    expect(ask('09:00', 180)).toBe(true)
  })

  it('allows one right after or right before the other', () => {
    expect(ask('11:00', 60)).toBe(false)
    expect(ask('09:00', 60)).toBe(false)
  })

  it('does not collide with itself when it is being edited', () => {
    expect(ask('10:15', 60, 'ten')).toBe(false)
  })
})

describe('an appointment that goes past midnight', () => {
  const night = [appointment('night', '23:30', 90)]
  const ask = (date: string, time: string, minutes = 30) =>
    checkConflicts({ date, time, duration_minutes: minutes }, night).conflicts

  it('takes the first hour of the next day', () => {
    expect(ask('2027-03-02', '00:15')).toMatchObject([
      { appointmentId: 'night', startTime: '23:30', endTime: '01:00', overlapMinutes: 30 },
    ])
    expect(ask('2027-03-02', '01:00')).toEqual([])
    expect(ask('2027-03-02', '23:30')).toEqual([])
  })

  it('does not get in the way of the day before', () => {
    expect(ask('2027-02-28', '23:30', 90)).toEqual([])
    expect(ask('2027-03-01', '00:15')).toEqual([])
  })
})

describe('lostSlotRace', () => {
  it('leaves one winner when two requests save the same time', () => {
    const both = [
      appointment('b', '10:00', 60, { created_order: 100 }),
      appointment('a', '10:30', 60, { created_order: 200 }),
    ]
    expect(lostSlotRace(both, 'b')).toBe(false)
    expect(lostSlotRace(both, 'a')).toBe(true)
  })

  it('breaks a tie by id so both requests reach the same answer', () => {
    const both = [appointment('b', '10:00'), appointment('a', '10:00')]
    expect(lostSlotRace(both, 'a')).toBe(false)
    expect(lostSlotRace(both, 'b')).toBe(true)
  })

  it('never lets an online request push out an appointment made by the staff', () => {
    const request = onlineRequestId('r')
    const both = [
      appointment(request, '10:00', 60, { created_order: 1 }),
      appointment('staff', '10:00', 60, { created_order: 2 }),
    ]
    expect(lostSlotRace(both, 'staff')).toBe(false)
    expect(lostSlotRace([{ ...both[0], created_order: 3 }, both[1]], request)).toBe(true)
  })

  it('ignores neighbours that do not overlap and appointments without a time', () => {
    const day = [
      appointment('first', '09:00', 60, { created_order: 1 }),
      appointment('loose', null, 60, { created_order: 1 }),
      appointment('mine', '10:00', 60, { created_order: 2 }),
    ]
    expect(lostSlotRace(day, 'mine')).toBe(false)
    expect(lostSlotRace(day, 'loose')).toBe(false)
    expect(lostSlotRace(day, 'unknown')).toBe(false)
  })
})

describe('holdsSlot', () => {
  const today = '2027-03-01'
  const open = { treatment_date: '2027-03-01', treatment_time: '10:00', status: 'scheduled' }

  it('is true while the appointment is still ahead', () => {
    expect(holdsSlot(open, today)).toBe(true)
    expect(holdsSlot({ ...open, status: 'pending', treatment_date: '2027-03-05' }, today)).toBe(true)
  })

  it('is false without an hour, once it is closed and once its day has passed', () => {
    expect(holdsSlot({ ...open, treatment_time: null }, today)).toBe(false)
    expect(holdsSlot({ ...open, status: 'completed' }, today)).toBe(false)
    expect(holdsSlot({ ...open, status: 'cancelled' }, today)).toBe(false)
    expect(holdsSlot({ ...open, is_refunded: true }, today)).toBe(false)
    expect(holdsSlot({ ...open, treatment_date: '2027-02-28' }, today)).toBe(false)
  })
})
