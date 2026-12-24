// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', () => ({}))

import { getQuotedPriceCents, listAppointments, type ScheduleRow, type ScheduleRows } from './schedule'

const DAY = '2026-06-10'
const now = { date: DAY, minutes: 12 * 60 }
const request = (id: string, over: ScheduleRow = {}): ScheduleRow => ({
  id, service_id: 'cleaning', status: 'pending', treatment_id: null, patient_name: 'Eva Sol',
  requested_date: DAY, requested_time: '13:00', ...over,
})
const appointment = (id: string, over: ScheduleRow = {}): ScheduleRow => ({
  id, treatment_date: DAY, treatment_time: '09:00', duration_minutes: 30, status: 'scheduled', ...over,
})
const idsOf = (rows: Partial<ScheduleRows>, date = DAY) =>
  listAppointments({ treatments: [], bookings: [], patients: [], services: [], publishedServices: [], ...rows }, date, { now })
    .map(({ id }) => id)

describe('who has the hours of a day', () => {
  // Nobody can come to it any more, and it was still in the way of whoever scheduled by hand
  it('is not a request whose hour already started without an answer', () => {
    const bookings = [
      request('yesterday', { requested_date: '2026-06-09', requested_time: '23:45' }),
      request('this-morning', { requested_time: '11:59' }),
      request('right-now', { requested_time: '12:00' }),
      request('this-afternoon'),
    ]
    expect(idsOf({ bookings })).toEqual(['public_booking:right-now', 'public_booking:this-afternoon'])
  })

  it('is an appointment that nobody has attended yet, also when its hour already started', () => {
    const treatments = [
      appointment('scheduled'),
      appointment('attended', { status: 'completed' }),
      appointment('cancelled', { status: 'cancelled' }),
      appointment('refunded', { is_refunded: true }),
      appointment('without-hour', { treatment_time: null }),
    ]
    expect(idsOf({ treatments })).toEqual(['scheduled'])
  })

  it('counts what starts late on the day before, and no other day', () => {
    const treatments = [
      appointment('two-days-ago', { treatment_date: '2026-06-08' }),
      appointment('yesterday', { treatment_date: '2026-06-09', treatment_time: '23:30' }),
      appointment('tomorrow', { treatment_date: '2026-06-11' }),
    ]
    expect(idsOf({ treatments })).toEqual(['yesterday', 'tomorrow'])
  })

  it('leaves out an answered request, because its appointment is already there', () => {
    const bookings = [
      request('rejected', { status: 'rejected' }),
      request('cancelled', { status: 'cancelled' }),
      request('with-appointment', { status: 'confirmed', treatment_id: 't1' }),
    ]
    expect(idsOf({ bookings })).toEqual([])
  })

  it('takes as long as the public page said', () => {
    const rows = {
      treatments: [], patients: [], bookings: [request('r1'), request('r2', { service_id: 'exam' })],
      services: [{ id: 'cleaning', est_minutes: 30 }, { id: 'exam', est_minutes: 20 }],
      publishedServices: [{ service_id: 'cleaning', custom_duration_minutes: 45 }],
    }
    expect(listAppointments(rows, DAY, { now }).map((row) => row.duration_minutes)).toEqual([45, 20])
  })
})

describe('the price that a request saves', () => {
  it('is the one of the service, and the lowest of the two when it is sent again', () => {
    expect(getQuotedPriceCents({ price_cents: 60000 })).toBe(60000)
    expect(getQuotedPriceCents({ price_cents: 50000 }, { quoted_price_cents: 60000 })).toBe(50000)
    expect(getQuotedPriceCents({ price_cents: 70000 }, { quoted_price_cents: 60000 })).toBe(60000)
  })

  it('is there even if one of the two is missing, and one of zero is a price', () => {
    // It was sent for the first time before requests saved their price
    expect(getQuotedPriceCents({ price_cents: 60000 }, {})).toBe(60000)
    expect(getQuotedPriceCents({ price_cents: null }, { quoted_price_cents: 60000 })).toBe(60000)
    expect(getQuotedPriceCents({ price_cents: 60000 }, { quoted_price_cents: 0 })).toBe(0)
    expect(getQuotedPriceCents({})).toBeNull()
  })
})
