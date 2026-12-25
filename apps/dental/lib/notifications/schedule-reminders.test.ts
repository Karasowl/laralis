// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)

import { stored } from '@/tests/helpers/convex-on-tables'
import { followReminder, scheduleReminders } from './schedule-reminders'

const appointment = { id: 't', patient_id: 'ana', status: 'scheduled', treatment_date: '2026-12-28', treatment_time: '10:00' }
const reminders = () => stored.scheduled_reminders ?? []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T18:00:00Z'))
  for (const table of Object.keys(stored)) delete stored[table]
  stored.clinics = [{ id: 'c', notification_settings: { reminder_enabled: true } }]
})
afterEach(() => { vi.useRealTimers() })

describe('a new appointment', () => {
  it('is reminded a day before, at the same time on the clock of the clinic', async () => {
    await scheduleReminders('c', [appointment])
    expect(reminders()).toMatchObject([{
      clinic_id: 'c', treatment_id: 't', patient_id: 'ana', status: 'pending', reminder_type: '24h',
      scheduled_for: '2026-12-27T16:00:00.000Z',
    }])
  })

  it.each([
    ['the clinic does not want reminders', { reminder_enabled: false }, {}],
    ['it is already done', { reminder_enabled: true }, { status: 'completed' }],
    ['the time to remind it is over', { reminder_enabled: true }, { treatment_date: '2026-12-21', treatment_time: '09:00' }],
  ])('is not reminded when %s', async (_why, settings, changes) => {
    stored.clinics[0].notification_settings = settings
    await scheduleReminders('c', [{ ...appointment, ...changes }])
    expect(reminders()).toHaveLength(0)
  })
})

describe('an appointment that changes', () => {
  beforeEach(() => scheduleReminders('c', [appointment]))

  it('is reminded at its new time', async () => {
    await followReminder('c', appointment, { ...appointment, treatment_date: '2026-12-30', treatment_time: '16:00' })
    expect(reminders()).toMatchObject([{ status: 'pending', scheduled_for: '2026-12-29T22:00:00.000Z' }])
  })

  it('is reminded again when it moves after the first reminder', async () => {
    Object.assign(reminders()[0], { status: 'sent', email_notification_id: 'e' })
    await followReminder('c', appointment, { ...appointment, treatment_date: '2026-12-30' })
    expect(reminders()).toMatchObject([{ status: 'pending', scheduled_for: '2026-12-29T16:00:00.000Z', email_notification_id: null }])
  })

  it('keeps quiet when it is cancelled, and speaks again when it is opened', async () => {
    const cancelled = { ...appointment, status: 'cancelled' }
    await followReminder('c', appointment, cancelled)
    expect(reminders()).toMatchObject([{ status: 'cancelled' }])
    await followReminder('c', cancelled, appointment)
    expect(reminders()).toMatchObject([{ status: 'pending' }])
  })

  it('does not send what was sent again when only something else changed', async () => {
    reminders()[0].status = 'sent'
    await followReminder('c', appointment, { ...appointment, notes: 'trae radiografía' } as typeof appointment)
    expect(reminders()).toMatchObject([{ status: 'sent' }])
  })

  it('gets one when it was done and somebody corrects it to one that is ahead', async () => {
    stored.scheduled_reminders = []
    await followReminder('c', { ...appointment, status: 'completed' }, appointment)
    expect(reminders()).toHaveLength(1)
  })
})
