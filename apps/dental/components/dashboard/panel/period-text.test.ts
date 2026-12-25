import { describe, expect, it } from 'vitest'
import { formatComparedPeriod, formatDuration, formatPeriod, gainFromDoubling } from './period-text'

describe('formatPeriod', () => {
  it('writes the period in the language of the screen', () => {
    expect(formatPeriod({ from: '2026-05-01', to: '2026-05-31' }, 'es')).toMatch(/^1.*31.*may.*2026$/)
    expect(formatPeriod({ from: '2026-05-01', to: '2026-05-31' }, 'en')).toMatch(/^May 1.*31, 2026$/)
  })

  it('keeps the exact day in any time zone and survives a broken date', () => {
    expect(formatPeriod({ from: '2026-05-01', to: '2026-05-01' }, 'es')).toMatch(/^1 .*may.* 2026$/)
    expect(formatPeriod({ from: '', to: '' }, 'es')).toBe('')
  })
})

describe('formatComparedPeriod', () => {
  const current = { from: '2026-12-01', to: '2026-12-24' }

  it('writes the days of the other period, with the year only when it is another one', () => {
    expect(formatComparedPeriod({ from: '2026-11-01', to: '2026-11-24' }, current, 'es')).toMatch(/^1.24 nov$/)
    expect(formatComparedPeriod({ from: '2026-11-21', to: '2026-12-05' }, current, 'es')).toMatch(/^21 nov.*5 dic$/)
    expect(formatComparedPeriod({ from: '2025-12-01', to: '2025-12-24' }, current, 'es')).toMatch(/^1.24 dic 2025$/)
    expect(formatComparedPeriod({ from: '2026-11-01', to: '2026-11-24' }, current, 'en')).toMatch(/^Nov 1.*24$/)
  })
})

describe('formatDuration', () => {
  it('rounds before splitting, so an hour never reads as 60 minutes', () => {
    expect(formatDuration(119.7)).toBe('2h 0m')
    expect(formatDuration(57)).toBe('57m')
    expect(formatDuration(510)).toBe('8h 30m')
    expect(formatDuration(480, true)).toBe('8h')
    expect(formatDuration(-5)).toBe('0m')
  })
})

describe('gainFromDoubling', () => {
  it('earns again what the service already earned, and takes it to a year by elapsed days', () => {
    const may = { from: '2026-05-01', to: '2026-05-31' }

    expect(gainFromDoubling(500000, may, new Date(2026, 5, 10))).toEqual({ periodCents: 500000, yearCents: 5887097 })
    expect(gainFromDoubling(500000, may, new Date(2026, 4, 10)).yearCents).toBe(18250000)
  })

  it('does not take a few days to a whole year', () => {
    const today = { from: '2026-05-20', to: '2026-05-20' }
    const may = { from: '2026-05-01', to: '2026-05-31' }

    expect(gainFromDoubling(500000, today, new Date(2026, 4, 20))).toEqual({ periodCents: 500000, yearCents: null })
    expect(gainFromDoubling(500000, may, new Date(2026, 4, 6)).yearCents).toBeNull()
    expect(gainFromDoubling(500000, may, new Date(2026, 4, 7)).yearCents).toBe(26071429)
  })
})
