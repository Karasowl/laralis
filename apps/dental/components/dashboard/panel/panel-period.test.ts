import { describe, expect, it } from 'vitest'
import type { DatePreset } from '@/components/ui/smart-filters'
import {
  isCurrentCalendarMonth,
  isFinishedPeriod,
  isUpcomingPeriod,
  periodLabelFor,
  resolvePeriodSelection,
  untilToday,
} from './panel-period'

const may = { from: '2026-05-01', to: '2026-05-31' }
const as = (preset: DatePreset) => () => preset

describe('resolvePeriodSelection', () => {
  it('keeps the exact days of the presets that useDateFilter does not know', () => {
    const last7 = { from: '2026-05-14', to: '2026-05-20' }
    const last30 = { from: '2026-04-21', to: '2026-05-20' }
    const thisYear = { from: '2026-01-01', to: '2026-05-20' }

    expect(resolvePeriodSelection(last7, may, as('last7days'), false)).toEqual({ action: 'custom', range: last7 })
    expect(resolvePeriodSelection(last30, may, as('last30days'), false)).toEqual({ action: 'custom', range: last30 })
    expect(resolvePeriodSelection(thisYear, may, as('thisYear'), false)).toEqual({ action: 'custom', range: thisYear })
  })

  it('uses the named period when both ranges are the same', () => {
    const week = { from: '2026-05-18', to: '2026-05-24' }
    expect(resolvePeriodSelection(week, may, as('thisWeek'), false)).toEqual({ action: 'period', period: 'week' })
    expect(resolvePeriodSelection(may, week, as('thisMonth'), false)).toEqual({ action: 'period', period: 'month' })
  })

  it('does not move the period when another filter changes', () => {
    expect(resolvePeriodSelection({ ...may }, may, as('thisMonth'), true)).toEqual({ action: 'keep' })
    expect(resolvePeriodSelection(undefined, may, as('custom'), true)).toEqual({ action: 'keep' })
  })

  it('goes back to the month when every filter is cleared, and to all time when only the period is', () => {
    const custom = { from: '2026-05-04', to: '2026-05-09' }
    const none = { from: '', to: '' }
    expect(resolvePeriodSelection(none, custom, as('allTime'), true)).toEqual({ action: 'period', period: 'month' })
    expect(resolvePeriodSelection(none, custom, as('allTime'), false)).toEqual({ action: 'period', period: 'allTime' })
  })

  it('ignores a range without one of its ends', () => {
    expect(resolvePeriodSelection({ from: '2026-05-04', to: '' }, may, as('custom'), false)).toEqual({ action: 'keep' })
  })
})

describe('periodLabelFor', () => {
  it('only names the periods that the picker shows by name', () => {
    expect(periodLabelFor('thisMonth')).toBe('month')
    expect(periodLabelFor('thisYear')).toBe('year')
    expect(periodLabelFor('lastMonth')).toBe('period')
    expect(periodLabelFor('allTime')).toBe('period')
  })
})

describe('current and finished periods', () => {
  const now = new Date(2026, 4, 20, 12)

  it('counts people until today, the appointments ahead have not happened', () => {
    expect(untilToday(may, now)).toEqual({ from: '2026-05-01', to: '2026-05-20' })
    expect(untilToday({ from: '2026-04-01', to: '2026-04-30' }, now)).toEqual({ from: '2026-04-01', to: '2026-04-30' })
    // Nothing of it has happened, and an upside down range would fail
    expect(untilToday({ from: '2026-06-01', to: '2026-06-30' }, now)).toEqual({ from: '2026-06-01', to: '2026-06-30' })
  })

  it('recognises the whole current month', () => {
    expect(isCurrentCalendarMonth(may, now)).toBe(true)
    expect(isCurrentCalendarMonth({ from: '2026-05-01', to: '2026-05-20' }, now)).toBe(false)
    expect(isCurrentCalendarMonth({ from: '2026-04-01', to: '2026-04-30' }, now)).toBe(false)
  })

  it('treats a period as finished when no later day is left to plan for', () => {
    expect(isFinishedPeriod({ from: '2026-04-01', to: '2026-04-30' }, now)).toBe(true)
    expect(isFinishedPeriod(may, now)).toBe(false)
  })

  it('knows that a period from tomorrow on has not started', () => {
    expect(isUpcomingPeriod({ from: '2026-05-21', to: '2026-05-21' }, now)).toBe(true)
    expect(isUpcomingPeriod({ from: '2026-06-01', to: '2026-06-30' }, now)).toBe(true)
    expect(isUpcomingPeriod({ from: '2026-05-20', to: '2026-06-30' }, now)).toBe(false)
    expect(isUpcomingPeriod(may, now)).toBe(false)
  })

  it('looks back in the periods that end today, like the last 30 days', () => {
    expect(isFinishedPeriod({ from: '2026-04-21', to: '2026-05-20' }, now)).toBe(true)
    expect(isFinishedPeriod({ from: '2020-01-01', to: '2026-05-20' }, now)).toBe(true)
    // Today by itself still has patients to come
    expect(isFinishedPeriod({ from: '2026-05-20', to: '2026-05-20' }, now)).toBe(false)
  })
})
