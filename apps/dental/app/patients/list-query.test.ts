import { describe, expect, it } from 'vitest'
import { getPresetRange } from '@/components/ui/smart-filters'
import type { ListedPatient } from '@/hooks/use-patients'
import { filterPatients, readListState, writeListState } from './list-query'

const TODAY = '2026-12-23'

const patient = (id: string, extra: Partial<ListedPatient> = {}) =>
  ({ id, first_name: id, last_name: 'Prueba', ...extra }) as ListedPatient

const patients = [
  patient('José', { gender: 'male', birth_date: '2008-12-24', first_visit_date: '2026-12-01', acquisition_type: 'direct' }),
  patient('Lía', {
    gender: 'female', birth_date: '2008-12-23', first_visit_date: '2026-11-30', campaign_id: 'c1',
    // Only an appointment, which nobody can charge today
    activity: { treatments: 1, visits: 1, spent_cents: 0, paid_cents: 0, balance_cents: 0, booked_cents: 200000 },
  }),
  patient('Nora', { phone: '722 555 0101', activity: { treatments: 1, visits: 1, spent_cents: 0, paid_cents: 0, balance_cents: 100, booked_cents: 0 } }),
]

const find = (query: string) => filterPatients(patients, readListState(query), TODAY).map(({ id }) => id)

describe('patient list in the address', () => {
  it('comes back as it was left', () => {
    const query = 'origin=direct%2Cnot_recorded&sex=female&age=18-30&from=2026-12-01&to=2026-12-31&debt=1&search=ana&page=3'
    expect(new URLSearchParams(writeListState('', readListState(query))).get('page')).toBe('3')
    expect(readListState(writeListState('', readListState(query)))).toEqual(readListState(query))
  })

  it('has nothing written when nothing is filtered', () => {
    expect(writeListState('', readListState(''))).toBe('')
    expect('has_debt' in readListState('').filters).toBe(false)
  })

  it('leaves nobody out when the period is all the time', () => {
    // The picker says "all the time" with a range from 2020 to today, and some have no date
    const filters = { ...readListState('').filters, first_visit_date: getPresetRange('allTime') }

    expect(writeListState('from=2026-12-01', { filters })).toBe('')
  })

  it('goes to the first page when the list changes, and keeps what is not of the list', () => {
    expect(writeListState('page=4&view_id=p1', { search: 'ana' })).toBe('view_id=p1&search=ana')
    expect(writeListState('search=ana', { pageIndex: 1 })).toBe('search=ana&page=2')
  })

  it('ignores what the address should not say', () => {
    expect(readListState('origin=tv&sex=x&age=old&page=-2')).toEqual(readListState(''))
  })
})

describe('filterPatients', () => {
  it('finds without accents and by phone', () => {
    expect(find('search=jose')).toEqual(['José'])
    expect(find('search=5550101')).toEqual(['Nora'])
  })

  it('tells the origins apart, also the patients nobody recorded', () => {
    expect(find('origin=direct')).toEqual(['José'])
    expect(find('origin=campaign')).toEqual(['Lía'])
    expect(find('origin=not_recorded')).toEqual(['Nora'])
    expect(find('origin=direct,campaign')).toEqual(['José', 'Lía'])
  })

  it('counts the birthday from the day it happens', () => {
    // José turns 18 tomorrow and Lía turned 18 today
    expect(find('age=0-17')).toEqual(['José'])
    expect(find('age=18-30')).toEqual(['Lía'])
  })

  it('filters by sex, first visit and debt', () => {
    expect(find('sex=female')).toEqual(['Lía'])
    expect(find('from=2026-12-01')).toEqual(['José'])
    expect(find('to=2026-11-30')).toEqual(['Lía'])
    expect(find('debt=1')).toEqual(['Nora'])
  })
})
