import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectPreset, getPresetRange } from './date-range'

describe('detectPreset', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('calls a whole month "this month" on its last day, not "last 30 days"', () => {
    vi.setSystemTime(new Date(2026, 10, 30, 12))

    expect(detectPreset(getPresetRange('thisMonth'))).toBe('thisMonth')
    expect(getPresetRange('thisMonth')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('calls a whole week "this week" on Sunday, not "last 7 days"', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12))

    expect(detectPreset(getPresetRange('thisWeek'))).toBe('thisWeek')
  })

  it('still knows the last days in the middle of the month', () => {
    vi.setSystemTime(new Date(2026, 11, 23, 12))

    expect(detectPreset(getPresetRange('last7days'))).toBe('last7days')
    expect(detectPreset(getPresetRange('last30days'))).toBe('last30days')
    expect(detectPreset({ from: '2026-12-02', to: '2026-12-09' })).toBe('custom')
  })
})
