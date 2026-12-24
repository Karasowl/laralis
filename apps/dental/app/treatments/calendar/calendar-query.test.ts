import { describe, expect, it } from 'vitest'
import { readCalendarState, writeCalendarState } from './calendar-query'

const TODAY = '2026-12-23'

describe('readCalendarState', () => {
  it('opens on the month of today', () => {
    expect(readCalendarState('', TODAY)).toEqual({ view: 'month', date: TODAY })
  })

  it('returns to the view and the day that are in the address', () => {
    expect(readCalendarState('?view=week&date=2027-01-15', TODAY)).toEqual({ view: 'week', date: '2027-01-15' })
  })

  it('ignores what makes no sense, like the address a push notice sends', () => {
    expect(readCalendarState('view=year&date=2027-02-30', TODAY)).toEqual({ view: 'month', date: TODAY })
    expect(readCalendarState('booking=b1', TODAY)).toEqual({ view: 'month', date: TODAY })
  })
})

describe('writeCalendarState', () => {
  it('comes back the same after going to the address and back', () => {
    const query = writeCalendarState('', { view: 'day', date: '2027-01-15' }, TODAY)

    expect(readCalendarState(query, TODAY)).toEqual({ view: 'day', date: '2027-01-15' })
  })

  it('changes only what it is told', () => {
    expect(writeCalendarState('view=week&date=2027-01-15', { date: '2027-01-22' }, TODAY)).toBe('view=week&date=2027-01-22')
    expect(writeCalendarState('view=week&date=2027-01-15&booking=b1', { view: 'day' }, TODAY)).toBe('view=day&date=2027-01-15&booking=b1')
  })

  it('leaves today out, so tomorrow the same address opens on tomorrow', () => {
    expect(writeCalendarState('view=week&date=2027-01-15', { date: TODAY }, TODAY)).toBe('view=week')
    expect(writeCalendarState('view=week', { view: 'month' }, TODAY)).toBe('')
  })
})
