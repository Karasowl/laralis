import { describe, expect, it } from 'vitest'
import { findDecliningServices } from './service-trend'

const treat = (service_id: string | null, dates: string[]) =>
  dates.map(treatment_date => ({ service_id, treatment_date }))
const days = (month: string, from: number, to: number, skip: number[] = []) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .filter(day => !skip.includes(day))
    .map(day => `${month}-${String(day).padStart(2, '0')}`)

describe('findDecliningServices', () => {
  it('does not see a fall in a service done once every day', () => {
    for (const last of [1, 3, 5, 7, 9, 31]) {
      expect(findDecliningServices(treat('resina', days('2026-05', 1, last)), {
        from: '2026-05-01',
        to: `2026-05-${String(last).padStart(2, '0')}`,
      })).toEqual([])
    }
  })

  it('does not blame the weekend at the end of the week', () => {
    // Monday 4 to Sunday 10 of May 2026, closed on Saturday and Sunday
    expect(findDecliningServices(treat('resina', days('2026-05', 4, 8)), { from: '2026-05-04', to: '2026-05-10' })).toEqual([])
  })

  it('does not blame the holidays', () => {
    // Every day the same, closed since the 19th
    const treatments = [...treat('resina', days('2026-12', 1, 18)), ...treat('resina', days('2026-12', 1, 18))]
    expect(findDecliningServices(treatments, { from: '2026-12-01', to: '2026-12-30' })).toEqual([])
    // Nor on the fourth day of the holidays, nor two weeks closed in the middle
    expect(findDecliningServices(treatments, { from: '2026-12-01', to: '2026-12-22' })).toEqual([])
    expect(findDecliningServices(
      treat('resina', [...days('2026-10', 1, 31), ...days('2026-11', 15, 30)]),
      { from: '2026-10-01', to: '2026-11-30' }
    )).toEqual([])
  })

  it('sees the fall when patients stop coming on some days', () => {
    const weekdays = (month: string, from: number, to: number, open: number[]) => days(month, from, to).filter(date =>
      open.includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
    const everyDay = [1, 2, 3, 4, 5, 6]
    // From Monday to Saturday until 11 November, then only on Fridays and Saturdays
    const treatments = treat('limpieza', [
      ...weekdays('2026-10', 1, 31, everyDay),
      ...weekdays('2026-11', 1, 11, everyDay),
      ...weekdays('2026-11', 12, 30, [5, 6]),
      ...weekdays('2026-12', 1, 22, [5, 6]),
    ])
    const [service] = findDecliningServices(treatments, { from: '2026-10-01', to: '2026-12-22' })

    expect(service.service_id).toBe('limpieza')
    expect(service.decline_rate).toBeLessThan(-0.5)
  })

  it('measures the change of pace between the two halves', () => {
    // 31 days: 1 to 15 against 17 to 31. Every day is a working day.
    const treatments = [
      ...treat('resina', [...days('2026-05', 1, 15), ...days('2026-05', 1, 15)]),
      ...treat('resina', days('2026-05', 17, 31)),
      ...treat('limpieza', days('2026-05', 1, 31)),
    ]
    const result = findDecliningServices(treatments, { from: '2026-05-01', to: '2026-05-31' })

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ service_id: 'resina', frequency: 15 })
    expect(result[0].decline_rate).toBeCloseTo(-0.5, 5)
  })

  it('does not see a fall in a service done every Tuesday and Friday', () => {
    const tuesdaysAndFridays = (month: string, last: number) => days(month, 1, last).filter(date =>
      [2, 5].includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
    for (const [month, last] of [['2026-09', 30], ['2026-11', 30], ['2026-12', 23]] as const) {
      const treatments = [
        ...treat('limpieza', tuesdaysAndFridays(month, last)),
        ...treat('consulta', days(month, 1, last)),
      ]
      expect(findDecliningServices(treatments, { from: `${month}-01`, to: `${month}-${last}` })).toEqual([])
    }
  })

  it('does not call a fall what is one patient less', () => {
    const treatments = [
      ...treat('corona', ['2026-05-02', '2026-05-05', '2026-05-09', '2026-05-20', '2026-05-22']),
      ...treat('limpieza', days('2026-05', 1, 31)),
    ]
    expect(findDecliningServices(treatments, { from: '2026-05-01', to: '2026-05-31' })).toEqual([])
  })

  it('does not alarm for what chance does in a small clinic', () => {
    // Four patients a day on average, always the same clinic. A fixed series of random numbers
    let seed = 7
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    let alarms = 0
    for (let month = 0; month < 200; month++) {
      const treatments = days('2026-10', 1, 31).flatMap(date =>
        Array.from({ length: 8 }).filter(() => random() < 0.5)
          .map(() => ({ service_id: ['a', 'b', 'c', 'd'][Math.floor(random() * 4)], treatment_date: date })))
      if (findDecliningServices(treatments, { from: '2026-10-01', to: '2026-10-31' }).length > 0) alarms++
    }
    expect(alarms / 200).toBeLessThan(0.15)
  })

  it('needs at least three treatments in the first half', () => {
    const treatments = [
      ...treat('corona', ['2026-05-02', '2026-05-03']),
      ...treat('limpieza', days('2026-05', 1, 31)),
    ]
    expect(findDecliningServices(treatments, { from: '2026-05-01', to: '2026-05-31' })).toEqual([])
  })

  it('ignores treatments without a service', () => {
    const treatments = [...treat(null, days('2026-05', 1, 10)), ...treat('limpieza', days('2026-05', 1, 31))]
    expect(findDecliningServices(treatments, { from: '2026-05-01', to: '2026-05-31' })).toEqual([])
  })
})
