import { describe, expect, it } from 'vitest'
import { countFirstHalfByService } from './first-half'

const may = { from: '2026-05-01', to: '2026-05-31' }
const on = (...days: number[]) =>
  days.map((day) => ({ service_id: 'crown', treatment_date: `2026-05-${String(day).padStart(2, '0')}T10:00:00Z` }))

describe('countFirstHalfByService', () => {
  it('leaves out the day in the middle and the second half', () => {
    // From the 1st to the 31st the middle is the 16th
    expect(countFirstHalfByService(on(1, 15, 16, 17, 31), may).get('crown')).toBe(2)
  })

  it('cuts at the last day that somebody came, not at the end of the period', () => {
    expect(countFirstHalfByService(on(1, 5, 6, 10), may).get('crown')).toBe(2)
  })

  it('does not count what is outside the period, and has nothing to say without treatments', () => {
    const april = { service_id: 'crown', treatment_date: '2026-04-30' }
    expect(countFirstHalfByService([april, ...on(2, 20)], may).get('crown')).toBe(1)
    expect(countFirstHalfByService([], may).size).toBe(0)
  })
})
