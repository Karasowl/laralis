import { describe, expect, it } from 'vitest'
import { readListState, writeListState } from './list-query'

describe('the list of prescriptions in the address', () => {
  it('comes back as it was left', () => {
    const query = 'status=cancelled&patient=p1&from=2026-12-01&to=2026-12-31&search=ana'
    expect(readListState(query)).toEqual({
      filters: { status: 'cancelled', patientId: 'p1', startDate: '2026-12-01', endDate: '2026-12-31' },
      search: 'ana',
    })
    expect(writeListState('', readListState(query))).toBe(query)
  })

  it('has nothing written when nothing is filtered, and keeps what is not of the list', () => {
    expect(writeListState('', readListState(''))).toBe('')
    expect(writeListState('other=1&search=ana', { search: ' ' })).toBe('other=1')
  })

  it('ignores a state that nobody can look for', () => {
    expect(readListState('status=lost').filters.status).toBe('')
    expect(readListState('status=dispensed').filters.status).toBe('')
    expect(readListState('status=expired').filters.status).toBe('expired')
  })
})
