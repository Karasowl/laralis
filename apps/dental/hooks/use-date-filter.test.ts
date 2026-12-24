import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDateFilter } from './use-date-filter'

describe('useDateFilter', () => {
  // 31 December 2026, 23:58 in Mexico City
  beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-01T05:58:00Z') }) })
  afterEach(() => { vi.useRealTimers() })

  it('changes the day, the month and the year with the page open', () => {
    const { result } = renderHook(() => useDateFilter())
    expect(result.current.currentRange).toEqual({ from: '2026-12-01', to: '2026-12-31' })

    act(() => { vi.advanceTimersByTime(3 * 60_000) })
    expect(result.current.currentRange).toEqual({ from: '2027-01-01', to: '2027-01-31' })
    act(() => result.current.setPeriod('today'))
    expect(result.current.currentRange).toEqual({ from: '2027-01-01', to: '2027-01-01' })
    act(() => result.current.setPeriod('year'))
    expect(result.current.currentRange).toEqual({ from: '2027-01-01', to: '2027-12-31' })
  })

  it('keeps the dates that the person chose', () => {
    const { result } = renderHook(() => useDateFilter())
    act(() => {
      result.current.setPeriod('custom')
      result.current.setCustomRange({ from: '2026-12-15', to: '2026-12-31' })
    })
    act(() => { vi.advanceTimersByTime(3 * 60_000) })
    expect(result.current.currentRange).toEqual({ from: '2026-12-15', to: '2026-12-31' })
  })

  it('does not compare "all time" with anything before it', () => {
    const { result } = renderHook(() => useDateFilter())
    act(() => {
      result.current.setPeriod('allTime')
      result.current.setComparison('last-year')
    })
    expect(result.current.previousRange).toBeUndefined()
  })
})
