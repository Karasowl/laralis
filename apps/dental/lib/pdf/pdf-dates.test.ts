import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatAge, formatDate } from './pdf-dates'

afterEach(() => vi.useRealTimers())

describe('formatDate', () => {
  it('writes the day in full and nothing when there is no day', () => {
    expect(formatDate('2026-12-23')).toBe('23 de diciembre de 2026')
    expect(formatDate('2026-01-01T05:00:00Z')).toBe('1 de enero de 2026')
    for (const nothing of [null, undefined, '', '2026-02-31', 'mañana']) expect(formatDate(nothing)).toBe('')
  })
})

describe('formatAge', () => {
  it.each([
    ['1990-12-24', '2026-12-23', '35 años'],
    ['1990-12-24', '2026-12-24', '36 años'],
    ['2025-12-23', '2026-12-23', '1 año'],
    ['2025-12-24', '2026-12-23', '11 meses'],
    ['2026-08-01', '2026-12-23', '4 meses'],
    ['2026-11-23', '2026-12-23', '1 mes'],
    ['2026-11-24', '2026-12-23', 'Menos de 1 mes'],
    ['2026-12-24', '2026-12-23', ''],
    ['no se sabe', '2026-12-23', ''],
    [null, '2026-12-23', ''],
  ])('of someone born on %s in a prescription of %s is "%s"', (birthDate, date, age) => {
    expect(formatAge(birthDate, date)).toBe(age)
  })

  it('counts until today in the clinic when the prescription has no date', () => {
    // Nine at night of December 23 in Mexico: the birthday is tomorrow
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T03:00:00Z') })
    expect(formatAge('1990-12-24', null)).toBe('35 años')
  })
})
