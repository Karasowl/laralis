import { describe, expect, it } from 'vitest'
import { appointmentInstant, dayLabel, reminderHours, reminderInstant, reminderTypeOf, smsReminderEvent } from './reminder-time'

describe('when a reminder goes out', () => {
  it('follows the clock of the clinic, whatever the clock of the server says', () => {
    const appointment = { treatment_date: '2026-12-28', treatment_time: '10:00:00' }
    expect(appointmentInstant(appointment).toISOString()).toBe('2026-12-28T16:00:00.000Z')
    expect(reminderInstant(appointment, 24).toISOString()).toBe('2026-12-27T16:00:00.000Z')
  })

  it('counts an evening appointment in its own day', () => {
    expect(appointmentInstant({ treatment_date: '2026-12-28', treatment_time: '20:30' }).toISOString())
      .toBe('2026-12-29T02:30:00.000Z')
  })

  it('takes an appointment without a time as one at noon', () => {
    expect(appointmentInstant({ treatment_date: '2026-12-28', treatment_time: null }).toISOString())
      .toBe('2026-12-28T18:00:00.000Z')
  })

  it('uses 24 hours when nobody chose, and respects a zero', () => {
    expect([undefined, null, { reminder_hours_before: null }, { reminder_hours_before: 'x' }].map(reminderHours))
      .toEqual([24, 24, 24, 24])
    expect(reminderHours({ reminder_hours_before: 0 })).toBe(0)
    expect(reminderHours({ reminder_hours_before: '48' })).toBe(48)
  })

  it('names each reminder with the words that the stored rows and the SMS settings use', () => {
    expect([24, 48, 1, 12].map(reminderTypeOf)).toEqual(['24h', '48h', '1h', 'custom'])
    expect(['24h', '48h', 'custom', '1h'].map(smsReminderEvent))
      .toEqual(['reminder_24h', 'reminder_24h', 'reminder_24h', 'reminder_2h'])
  })
})

describe('how a message says when the appointment is', () => {
  // 21:00 of the 27th at the clinic, already the 28th in UTC
  const now = new Date('2026-12-28T03:00:00Z')

  it.each([
    ['2026-12-27', 'hoy'],
    ['2026-12-28', 'mañana'],
    ['2026-12-30', 'en 3 días'],
  ])('%s is "%s"', (date, label) => {
    expect(dayLabel(date, now)).toBe(label)
  })
})
