import { act, fireEvent, render as renderPage, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectPreset, getPresetRange, SmartFilters } from '@/components/ui/smart-filters'
import { usePanelFilters } from './use-panel-filters'

const dateFilter = vi.hoisted(() => ({ allTimeFrom: '' }))
vi.mock('@/hooks/use-date-filter', async (original) => {
  const { useDateFilter } = await original<typeof import('@/hooks/use-date-filter')>()
  return {
    useDateFilter: () => {
      const state = useDateFilter()
      return dateFilter.allTimeFrom && state.period === 'allTime'
        ? { ...state, currentRange: { ...state.currentRange, from: dateFilter.allTimeFrom } }
        : state
    },
  }
})

const timeZone = process.env.TZ
beforeEach(() => {
  // The days of a clinic change at its own midnight, not at the one of the machine that runs this
  process.env.TZ = 'America/Mexico_City'
  dateFilter.allTimeFrom = ''
  vi.useFakeTimers({ now: new Date(2026, 4, 20, 12) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  if (timeZone === undefined) delete process.env.TZ
  else process.env.TZ = timeZone
})

const render = () => renderHook(({ periodOnly }) => usePanelFilters({ periodOnly }), {
  initialProps: { periodOnly: false },
})
type Hook = ReturnType<typeof render>['result']

/** The filter bar sends all its values on every change. */
const choose = (result: Hook, change: object) =>
  act(() => { result.current.onChange({ ...result.current.values, ...change }) })

describe('usePanelFilters', () => {
  it('opens on the current month, by day and without comparison', () => {
    const { result } = render()
    expect(result.current).toMatchObject({
      range: { from: '2026-05-01', to: '2026-05-31' },
      granularity: 'day',
      comparison: null,
    })
  })

  it('shows the days that the person chose', () => {
    const { result } = render()
    choose(result, { dateRange: getPresetRange('last30days') })
    expect(result.current.range).toEqual({ from: '2026-04-21', to: '2026-05-20' })
    choose(result, { dateRange: { from: '2026-05-04', to: '2026-05-08' } })
    expect(result.current.range).toEqual({ from: '2026-05-04', to: '2026-05-08' })
  })

  it.each([
    ['its dates', { from: '2020-01-01', to: '2026-05-20' }],
    ['a period without limits', { from: '', to: '' }],
  ])('shows all time when the picker sends %s', (_, dateRange) => {
    const { result } = render()
    choose(result, { dateRange })
    expect(result.current.range).toMatchObject({ to: '2026-05-20', allTime: true })
    // The first day is a choice of the shared filter, long before any clinic
    expect(result.current.range.from <= '2020-01-01').toBe(true)
    expect(detectPreset(result.current.values.dateRange)).toBe('allTime')

    // Another filter leaves it as it is
    choose(result, { comparison: 'previous' })
    expect(result.current.range.allTime).toBe(true)
    choose(result, { dateRange: getPresetRange('thisMonth') })
    expect(result.current.range).toEqual({ from: '2026-05-01', to: '2026-05-31' })
  })

  it('keeps the name of all time when it is asked from an earlier date', () => {
    dateFilter.allTimeFrom = '2000-01-01'
    const { result } = render()
    choose(result, { dateRange: getPresetRange('allTime') })
    expect(result.current.range).toEqual({ from: '2000-01-01', to: '2026-05-20', allTime: true })
    expect(detectPreset(result.current.values.dateRange)).toBe('allTime')
    choose(result, { comparison: 'previous' })
    expect(result.current.range.allTime).toBe(true)
  })

  it('groups a long period so the chart can be read, and goes back to days', () => {
    const { result } = render()
    choose(result, { dateRange: getPresetRange('allTime') })
    expect(result.current.granularity).toBe('month')
    choose(result, { dateRange: getPresetRange('thisMonth') })
    expect(result.current.granularity).toBe('day')
  })

  it('keeps the grouping of the person between periods of a similar length', () => {
    const { result } = render()
    choose(result, { granularity: 'week' })
    choose(result, { dateRange: getPresetRange('lastMonth') })
    expect(result.current.granularity).toBe('week')
  })

  it('compares a month that goes halfway with the same days', () => {
    const { result } = render()
    choose(result, { comparison: 'previous' })
    expect(result.current.comparison).toEqual({
      current: { from: '2026-05-01', to: '2026-05-20' },
      previous: { from: '2026-04-01', to: '2026-04-20' },
    })
    choose(result, { comparison: 'lastYear' })
    expect(result.current.comparison).toMatchObject({ previous: { from: '2025-05-01', to: '2025-05-20' } })
    // What is over is compared whole
    choose(result, { dateRange: getPresetRange('lastMonth'), comparison: 'previous' })
    expect(result.current.comparison).toEqual({
      current: { from: '2026-04-01', to: '2026-04-30' },
      previous: { from: '2026-03-01', to: '2026-03-31' },
    })
  })

  it('goes back to this month with "clear all" and with the X of the period', () => {
    // The X is a shortcut of the phone
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    let panel!: ReturnType<typeof usePanelFilters>
    function Bar() {
      panel = usePanelFilters({ periodOnly: false })
      return <SmartFilters filters={panel.filters} values={panel.values} onChange={panel.onChange} />
    }
    renderPage(<Bar />)
    const change = (next: object) => act(() => panel.onChange({ ...panel.values, ...next }))
    const shortcut = () => document.querySelector('button span[aria-hidden="true"]')
    const opened = { range: { from: '2026-05-01', to: '2026-05-31' }, granularity: 'day', comparison: null }
    expect(panel).toMatchObject(opened)
    expect(shortcut()).toBeNull()

    for (const preset of ['allTime', 'lastMonth'] as const) {
      change({ dateRange: getPresetRange(preset) })
      expect(panel.range.from).not.toBe('2026-05-01')
      fireEvent.click(shortcut()!)
      expect(panel).toMatchObject(opened)
      expect(panel.range.allTime).toBeUndefined()
    }

    change({ dateRange: getPresetRange('allTime'), comparison: 'previous' })
    fireEvent.click(screen.getByRole('button', { name: 'clearAll' }))
    expect(panel).toMatchObject(opened)
    expect(panel.range.allTime).toBeUndefined()
  })

  it('only offers the period where the other two change nothing', () => {
    const { result, rerender } = render()
    choose(result, { granularity: 'week', comparison: 'previous' })
    rerender({ periodOnly: true })
    expect(result.current.filters.map((filter) => filter.key)).toEqual(['dateRange'])
    choose(result, { dateRange: getPresetRange('lastMonth') })

    rerender({ periodOnly: false })
    expect(result.current).toMatchObject({ granularity: 'week', comparison: { previous: { from: '2026-03-01' } } })
  })

  it('moves on with the calendar while the panel stays open', () => {
    vi.setSystemTime(new Date(2026, 4, 31, 23, 50))
    const { result } = render()
    expect(result.current.range).toEqual({ from: '2026-05-01', to: '2026-05-31' })
    act(() => { vi.advanceTimersByTime(15 * 60_000) })
    expect(result.current.range).toEqual({ from: '2026-06-01', to: '2026-06-30' })
  })

  it('leaves the days that the person chose as they are at midnight', () => {
    vi.setSystemTime(new Date(2026, 4, 31, 23, 50))
    const { result } = render()
    choose(result, { dateRange: { from: '2026-05-04', to: '2026-05-08' } })
    const before = result.current.range
    act(() => { vi.advanceTimersByTime(15 * 60_000) })
    expect(result.current.range).toEqual(before)
  })
})
