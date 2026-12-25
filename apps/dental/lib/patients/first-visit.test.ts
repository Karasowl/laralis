import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', () => ({}))

import { pickFirstVisit } from './first-visit'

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

  it('goes back to the day the form wrote when a treatment had moved it before that by mistake', () => {
    const registered = { ...patient('2025-12-20'), acquisition_date: '2026-12-20' }

    expect(pickFirstVisit(registered, [], '2025-12-20')).toBe('2026-12-20')
    expect(pickFirstVisit(registered, ['2026-12-28'], '2025-12-20')).toBe('2026-12-20')
    expect(pickFirstVisit(registered, ['2026-12-10'], '2025-12-20')).toBe('2026-12-10')
  })

  it('is never the day they asked for an appointment on the public page', () => {
    const online = { ...patient('2026-12-22'), acquisition_date: '2026-12-18' }

    expect(pickFirstVisit(online, [], '2026-12-22')).toBe(null)
    expect(pickFirstVisit(online, ['2026-12-28'], '2026-12-22')).toBe('2026-12-28')
  })

  it('stays where somebody wrote it, also when a treatment of that same day is deleted', () => {
    // The day they arrived follows the first visit that is written by hand
    const corrected = { ...patient('2024-05-02'), acquisition_date: '2024-05-02' }

    expect(pickFirstVisit(corrected, [], '2024-05-02')).toBe('2024-05-02')
  })

  it('stays on the day of the registration, which the form wrote', () => {
    const registered = { ...patient('2026-12-20'), acquisition_date: '2026-12-20' }

    expect(pickFirstVisit(registered, ['2026-12-22'], '2026-12-20')).toBe('2026-12-20')
    expect(pickFirstVisit(registered, [], '2026-12-20')).toBe('2026-12-20')
  })

  it('is not the day of the registration when nobody wrote it, like with the quick form', () => {
    expect(pickFirstVisit(patient('2026-12-20'), ['2026-12-22'], '2026-12-20')).toBe('2026-12-22')
    expect(pickFirstVisit(patient('2026-12-20'), [], '2026-12-20')).toBe(null)
  })
})
