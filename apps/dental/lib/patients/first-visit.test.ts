import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', () => ({}))

import { pickFirstVisit } from './first-visit'

// Registered at 19:00 on the 20th in Mexico, when UTC is already in the 21st
const patient = (first_visit_date: string | null) => ({ first_visit_date, created_at: '2026-12-21T01:00:00Z' })

describe('the first visit of a patient', () => {
  it.each([
    ['is the first completed treatment', null, ['2026-12-23', '2026-12-21'], '2026-12-21'],
    ['goes back with an earlier one', '2026-12-20', ['2025-03-01'], '2025-03-01'],
    ['stays where somebody wrote it earlier', '2024-01-10', ['2026-12-20'], '2024-01-10'],
    ['is not known without any', null, [], null],
  ])('%s', (_name, current, days, expected) => {
    expect(pickFirstVisit(patient(current), days)).toBe(expected)
  })

  it.each([
    ['follows the treatment that was corrected', '2025-12-20', ['2026-12-20'], '2026-12-20'],
    ['goes on to the next one', '2025-12-20', ['2026-12-28', '2026-12-22'], '2026-12-22'],
    ['is not known anymore when it was the only one', '2025-12-20', [], null],
    ['stays when another one was done that same day', '2025-12-20', ['2025-12-20', '2026-12-22'], '2025-12-20'],
  ])('%s', (_name, current, days, expected) => {
    expect(pickFirstVisit(patient(current), days, '2025-12-20')).toBe(expected)
  })

  it('stays on the day of the registration, which the form wrote', () => {
    expect(pickFirstVisit(patient('2026-12-20'), ['2026-12-22'], '2026-12-20')).toBe('2026-12-20')
    expect(pickFirstVisit(patient('2026-12-20'), [], '2026-12-20')).toBe('2026-12-20')
  })
})
