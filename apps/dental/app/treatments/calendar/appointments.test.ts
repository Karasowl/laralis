import { describe, expect, it } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { pickShown, toCalendarDay, toDaySchedule } from './appointments'

const TODAY = '2027-01-15'

function treatment(changes: Partial<Treatment> & { id: string }): Treatment {
  return {
    treatment_date: TODAY,
    treatment_time: '10:00',
    minutes: 60,
    status: 'pending',
    price_cents: 50000,
    patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
    service: { id: 's1', name: 'Limpieza', variable_cost_cents: 0 },
    ...changes,
  } as Treatment
}

const request = (id: string, changes: Partial<PendingRequest> = {}): PendingRequest => ({
  id,
  status: 'pending',
  patient_name: 'Rosa Meza Ríos',
  patient_phone: null,
  patient_email: null,
  patient_notes: null,
  requested_date: TODAY,
  requested_time: '10:00',
  minutes: 60,
  service_name: 'Limpieza',
  price_cents: 60000,
  current_price_cents: null,
  created_at: null,
  is_over: false,
  ...changes,
})

const dayOf = (treatments: Treatment[], date = TODAY, requests: PendingRequest[] = []) =>
  toCalendarDay(date, treatments, TODAY, requests).appointments ?? []
const idsOf = (list: { id: string }[]) => list.map(({ id }) => id)

describe('toCalendarDay', () => {
  it('tells a day that has not arrived from a day without appointments', () => {
    expect(toCalendarDay(TODAY, null, TODAY)).toEqual({ date: TODAY, isToday: true, appointments: null })
    expect(toCalendarDay('2027-01-16', [], TODAY)).toEqual({ date: '2027-01-16', isToday: false, appointments: [] })
  })

  it('keeps the appointments of its day in the order of the clock', () => {
    const appointments = dayOf([
      treatment({ id: 'late', treatment_time: '21:15' }),
      treatment({ id: 'other day', treatment_date: '2027-01-16' }),
      treatment({ id: 'early', treatment_time: '07:00:00' }),
      treatment({ id: 'no hour', treatment_time: undefined }),
    ])

    expect(appointments.map(({ id, time }) => [id, time])).toEqual([['no hour', ''], ['early', '07:00'], ['late', '21:15']])
  })

  it('says which ones nobody closed, and what is owed for what was done', () => {
    const past = { treatment_date: '2027-01-10', pending_balance_cents: 20000 }
    const appointments = dayOf([
      treatment({ id: 'open', treatment_time: '08:00', ...past }),
      treatment({ id: 'done', treatment_time: '09:00', ...past, status: 'completed' }),
      treatment({ id: 'cancelled', treatment_time: '10:00', ...past, status: 'cancelled' }),
    ], '2027-01-10')

    expect(appointments.map(({ id, isUnclosed, owed }) => [id, isUnclosed, owed.doneCents])).toEqual([
      ['open', true, 0], ['done', false, 20000], ['cancelled', false, 0],
    ])
    // The one of today can still be attended
    expect(dayOf([treatment({ id: 'today' })])[0].isUnclosed).toBe(false)
  })

  it('gives every status its own name', () => {
    const appointments = dayOf([
      treatment({ id: '1', status: 'pending' }),
      treatment({ id: '2', status: 'completed' }),
      treatment({ id: '3', status: 'cancelled' }),
      treatment({ id: '4', status: 'completed', is_refunded: true }),
      treatment({ id: '5', status: 'no_show' as Treatment['status'] }),
    ])

    expect(appointments.map(({ status }) => status)).toEqual(['pending', 'completed', 'cancelled', 'refunded', 'cancelled'])
  })

  it('calls upcoming only what is still open from today on', () => {
    const upcoming = (changes: Partial<Treatment>, date = TODAY) =>
      dayOf([treatment({ id: '1', treatment_date: date, ...changes })], date)[0].isUpcoming

    expect(upcoming({})).toBe(true)
    expect(upcoming({}, '2027-01-14')).toBe(false)
    expect(upcoming({ status: 'cancelled' }, '2027-01-16')).toBe(false)
    expect(upcoming({ is_refunded: true }, '2027-01-16')).toBe(false)
  })

  it('writes the name of who has no last name', () => {
    const names = (last_name: unknown) => {
      const [{ patientName, shortName }] = dayOf([
        treatment({ id: '1', patient: { id: 'p1', first_name: 'Ana', last_name: last_name as string } }),
      ])
      return [patientName, shortName]
    }

    expect(names('Prueba')).toEqual(['Ana Prueba', 'Ana P.'])
    expect(names('')).toEqual(['Ana', 'Ana'])
    expect(names(null)).toEqual(['Ana', 'Ana'])
  })

  it('stands an appointment whose patient or service was deleted', () => {
    const [appointment] = dayOf([treatment({ id: '1', patient: undefined, service: undefined })])

    expect(appointment).toMatchObject({ patientName: '', shortName: '', serviceName: '' })
  })
})

describe('overlaps', () => {
  const overlapping = (treatments: Treatment[], date = TODAY) =>
    idsOf(dayOf(treatments, date).filter(({ hasOverlap }) => hasOverlap))

  it('marks both appointments that share time', () => {
    expect(overlapping([
      treatment({ id: 'a', treatment_time: '10:00', minutes: 60 }),
      treatment({ id: 'b', treatment_time: '10:30', minutes: 30 }),
      treatment({ id: 'c', treatment_time: '11:00', minutes: 30 }),
    ])).toEqual(['a', 'b'])
  })

  it('does not count what frees the hour', () => {
    const open = treatment({ id: 'open' })

    expect(overlapping([open, treatment({ id: 'x', status: 'cancelled' })])).toEqual([])
    expect(overlapping([open, treatment({ id: 'x', status: 'completed', is_refunded: true })])).toEqual([])
    expect(overlapping([open, treatment({ id: 'x', status: 'pending', is_refunded: true })])).toEqual([])
    expect(overlapping([open, treatment({ id: 'x', treatment_time: undefined })])).toEqual([])
  })

  it('leaves the days that already passed alone, as the server does', () => {
    const past = { treatment_date: '2027-01-14' }

    expect(overlapping([treatment({ id: 'a', ...past }), treatment({ id: 'b', ...past })], '2027-01-14')).toEqual([])
  })
})

describe('requests from the public page', () => {
  it('take their place among the appointments of their day, with their own status', () => {
    const appointments = dayOf(
      [treatment({ id: 'early', treatment_time: '08:00' }), treatment({ id: 'late', treatment_time: '12:00' })],
      TODAY,
      [request('asked'), request('other day', { requested_date: '2027-01-16' })]
    )

    expect(appointments.map(({ id, status }) => [id, status])).toEqual([['early', 'pending'], ['asked', 'request'], ['late', 'pending']])
    expect(appointments[1]).toMatchObject({
      time: '10:00', minutes: 60, patientName: 'Rosa Meza Ríos', shortName: 'Rosa M.', serviceName: 'Limpieza', priceCents: 60000,
    })
  })

  it('do not come before the appointments of the day: until then nothing is free', () => {
    expect(toCalendarDay(TODAY, null, TODAY, [request('asked')]).appointments).toBeNull()
  })

  it('hold their hour until it passes', () => {
    const [waiting] = dayOf([], TODAY, [request('asked')])
    const [past] = dayOf([], TODAY, [request('asked', { is_over: true })])

    expect([waiting.takesTime, past.takesTime]).toEqual([true, false])
  })

  it('are marked, like the appointment, when both want the same hour', () => {
    const marked = (changes: Partial<PendingRequest>) =>
      idsOf(dayOf([treatment({ id: 'open' })], TODAY, [request('asked', { requested_time: '10:30', ...changes })]).filter(({ hasOverlap }) => hasOverlap))

    expect(marked({})).toEqual(['open', 'asked'])
    expect(marked({ is_over: true })).toEqual([])
  })

  it('stand whoever wrote a single word as a name, and a service that was deleted', () => {
    const [appointment] = dayOf([], TODAY, [request('asked', { patient_name: ' Rosa ', service_name: null })])

    expect(appointment).toMatchObject({ patientName: 'Rosa', shortName: 'Rosa', serviceName: '' })
  })
})

describe('pickShown', () => {
  const day = dayOf(
    [treatment({ id: '08', treatment_time: '08:00' }), treatment({ id: '09', treatment_time: '09:00' }), treatment({ id: '12', treatment_time: '12:00' })],
    TODAY,
    [request('10'), request('11', { requested_time: '11:00' })]
  )

  it('keeps the first ones of the clock when they are all appointments', () => {
    const appointments = day.filter(({ status }) => status !== 'request')

    expect(idsOf(pickShown(appointments, 2))).toEqual(['08', '09'])
    expect(pickShown(appointments, 3)).toEqual(appointments)
  })

  it('does not leave out a request while there is an appointment to leave out', () => {
    expect(idsOf(pickShown(day, 3))).toEqual(['08', '10', '11'])
    expect(idsOf(pickShown(day, 1))).toEqual(['10'])
  })
})

describe('toDaySchedule', () => {
  const times = (list: (string | undefined)[]) =>
    toDaySchedule(dayOf(list.map((time, index) => treatment({ id: `${index}`, treatment_time: time }))))

  it('goes from 8:00 to 19:30 in a usual day', () => {
    const { slots, untimed } = times([])

    expect(untimed).toEqual([])
    expect(slots).toHaveLength(24)
    expect([slots[0].time, slots[23].time]).toEqual(['08:00', '19:30'])
  })

  it('opens earlier and closes later when there is somebody at those hours', () => {
    const { slots } = times(['07:00', '21:15'])

    expect([slots[0].time, slots[slots.length - 1].time]).toEqual(['07:00', '21:00'])
  })

  it('shows every appointment once, with or without an hour', () => {
    const { slots, untimed } = times(['07:00', '10:00', '10:00', '10:29', '10:30', undefined, 'soon', '23:59'])

    expect(idsOf(untimed)).toEqual(['5', '6'])
    expect(idsOf(slots.flatMap(({ appointments }) => appointments))).toEqual(['0', '1', '2', '3', '4', '7'])
    expect(idsOf(slots.find(({ time }) => time === '10:00')!.appointments)).toEqual(['1', '2', '3'])
  })

  it('says until when an hour is taken by whoever came before', () => {
    const taken = (treatments: Treatment[]) =>
      toDaySchedule(dayOf(treatments)).slots.flatMap(({ time, busyUntil }) => (busyUntil ? [`${time} ${busyUntil}`] : []))

    expect(taken([treatment({ id: 'long', minutes: 90 })])).toEqual(['10:30 11:30', '11:00 11:30'])
    expect(taken([treatment({ id: 'half hour', minutes: 30 })])).toEqual([])
    expect(taken([
      treatment({ id: 'long', minutes: 90 }),
      treatment({ id: 'longer', treatment_time: '10:45', minutes: 60 }),
    ])).toEqual(['10:30 11:30', '11:00 11:45', '11:30 11:45'])
  })

  it('leaves free the hours of what was cancelled, refunded or already attended', () => {
    const { slots } = toDaySchedule(dayOf([
      treatment({ id: 'cancelled', status: 'cancelled' }),
      treatment({ id: 'refunded', status: 'completed', is_refunded: true }),
      treatment({ id: 'attended', status: 'completed' }),
    ]))

    expect(slots.filter(({ busyUntil }) => busyUntil)).toEqual([])
  })
})
