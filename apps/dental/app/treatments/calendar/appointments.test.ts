import { describe, expect, it } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { toCalendarDay, toDaySchedule } from './appointments'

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

const dayOf = (treatments: Treatment[], date = TODAY) => toCalendarDay(date, treatments, TODAY).appointments ?? []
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
