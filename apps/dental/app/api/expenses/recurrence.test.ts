// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dueDateAfterEdit } from './recurrence'

const rent = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15, expense_date: '2026-01-15' }
const insurance = { is_recurring: true, recurrence_interval: 'yearly', expense_date: '2025-05-10', next_recurrence_date: '2027-05-10' }

afterEach(() => vi.useRealTimers())

describe('dueDateAfterEdit', () => {
  it('does not skip a month when the person moved the date of one that was already created', () => {
    // February and March were created, and March was paid on April 2
    const before = { ...rent, next_recurrence_date: '2026-04-15' }
    expect(dueDateAfterEdit(before, { ...before, recurrence_day: 20 }, '2026-04-02')).toBe('2026-04-20')
  })

  it.each([
    ['another month', '2025-05-10', '2025-08-20', '2027-08-20'],
    ['the end of the year before', '2025-01-05', '2024-12-20', '2026-12-20'],
    ['the beginning of the next year', '2025-12-20', '2026-01-05', '2028-01-05'],
    ['the right year', '2016-05-10', '2025-05-10', '2027-05-10'],
    ['a few days before the copy of that year', '2025-05-10', '2026-04-28', '2027-04-28'],
    ['almost a year before', '2025-05-10', '2024-06-10', '2027-06-10'],
  ])('moves the next year together with the date when it is corrected to %s', (_name, wrong, right, next) => {
    const before = { ...insurance, expense_date: wrong, next_recurrence_date: `2027${wrong.slice(4)}` }
    expect(dueDateAfterEdit(before, { ...before, expense_date: right }, `2026${wrong.slice(4)}`)).toBe(next)
  })

  it.each([
    ['2026-01-15', '2026-07-15', '2027-01-15'],
    ['2026-11-15', '2027-03-15', '2027-11-15'],
  ])('continues on the day of the year of the expense when it was monthly by mistake (%s)', (expense_date, next_recurrence_date, next) => {
    const before = { ...rent, expense_date, next_recurrence_date }
    const lastCreated = `${next_recurrence_date.slice(0, 6)}${Number(next_recurrence_date[6]) - 1}-15`
    expect(dueDateAfterEdit(before, { ...before, recurrence_interval: 'yearly' }, lastCreated)).toBe(next)
  })

  it.each([
    ['2026-03-10', '2026-04-14', '2026-04-07', '2026-04-10'],
    ['2026-03-30', '2026-04-13', '2026-04-06', '2026-04-30'],
  ])('does not skip a month when it was weekly by mistake (%s)', (expense_date, next_recurrence_date, lastCreated, next) => {
    const before = { is_recurring: true, recurrence_interval: 'weekly', expense_date, next_recurrence_date }
    const after = { ...before, recurrence_interval: 'monthly', recurrence_day: Number(expense_date.slice(8)) }
    expect(dueDateAfterEdit(before, after, lastCreated)).toBe(next)
  })

  it('continues on the next date when it repeats again, without the months that it was stopped', () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z') })
    const after = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15, expense_date: '2026-08-15' }
    // As the screen leaves it when it is cancelled
    const cancelled = { ...after, is_recurring: false, recurrence_interval: null, recurrence_day: null, next_recurrence_date: null }
    expect(dueDateAfterEdit(cancelled, after, null)).toBe('2027-01-15')
    expect(dueDateAfterEdit(cancelled, after, '2026-10-15')).toBe('2027-01-15')
    expect(dueDateAfterEdit({ ...cancelled, recurrence_interval: 'monthly' }, after, null)).toBe('2027-01-15')
    // The one of today is not in the past
    expect(dueDateAfterEdit(cancelled, { ...after, recurrence_day: 24 }, null)).toBe('2026-12-24')
  })

  it('does not create the past months of an old expense that never repeated', () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T18:00:00Z') })
    const after = { ...rent, expense_date: '2025-09-15' }
    expect(dueDateAfterEdit({ ...after, recurrence_interval: null, next_recurrence_date: null }, after, null)).toBe('2027-01-15')
    expect(dueDateAfterEdit({ ...after, next_recurrence_date: null }, after, null)).toBe('2027-01-15')
  })
})
