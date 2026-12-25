import { describe, expect, it } from 'vitest'
import { getPresetRange } from '@/components/ui/smart-filters'
import { isInList, readListState, toServerQuery, writeListState } from './list-query'

describe('readListState', () => {
  it('starts with no filter at all', () => {
    const state = readListState('')

    expect(state).toEqual({
      filters: {
        treatment_date: { from: '', to: '' },
        status: [],
        service_id: [],
        patient_id: [],
        price_cents: { from: '', to: '' },
      },
      type: 'all',
      search: '',
      pageIndex: 0,
    })
  })

  it('ignores values that make no sense', () => {
    const state = readListState('page=abc&type=nothing&status=paid,completed&min=-5&max=x')

    expect(state.pageIndex).toBe(0)
    expect(state.type).toBe('all')
    expect(state.filters.status).toEqual(['completed'])
    expect(state.filters.price_cents).toEqual({ from: '', to: '' })
  })
})

describe('writeListState', () => {
  it('comes back the same after going to the address and back', () => {
    const filters = {
      treatment_date: { from: '2026-12-01', to: '2026-12-31' },
      status: ['pending', 'completed'],
      service_id: ['service-1'],
      patient_id: ['patient-1', 'patient-2'],
      price_cents: { from: '100.50', to: '900' },
      has_balance: true,
    }
    const query = writeListState('', { filters, type: 'appointments', search: 'María Núñez & hijo' })
    const withPage = writeListState(query, { pageIndex: 2 })

    expect(readListState(withPage)).toEqual({
      filters,
      type: 'appointments',
      search: 'María Núñez & hijo',
      pageIndex: 2,
    })
  })

  it('keeps the appointments that are still to come when the period is all the time', () => {
    // The picker says "all the time" with a range that ends today
    const allTime = getPresetRange('allTime')
    const filters = { ...readListState('from=2026-12-01&to=2026-12-31').filters, treatment_date: allTime }

    expect(writeListState('from=2026-12-01&to=2026-12-31', { filters })).toBe('')
  })

  it('returns to the first page when what is listed changes', () => {
    expect(readListState(writeListState('page=4', { search: 'ana' })).pageIndex).toBe(0)
    expect(readListState(writeListState('page=4', { type: 'treatments' })).pageIndex).toBe(0)
  })

  it('leaves alone the rest of the address and what was already filtered', () => {
    const query = writeListState('patient_id=p1&status=completed&page=3', { search: 'ana' })

    expect(new URLSearchParams(query).get('patient_id')).toBe('p1')
    expect(readListState(query).filters.status).toEqual(['completed'])
  })

  it('leaves a clean address when nothing is filtered', () => {
    const filtered = writeListState('', { search: 'ana', pageIndex: 3 })

    expect(writeListState(filtered, { search: '  ', pageIndex: 0 })).toBe('')
  })
})

describe('toServerQuery', () => {
  it('sends the price in whole cents', () => {
    const state = readListState('min=19.99&max=1100.1')

    expect(toServerQuery(state, { pageSize: 50, today: '2026-12-23' })).toMatchObject({
      page: 0,
      pageSize: 50,
      priceFrom: 1999,
      priceTo: 110010,
      hasBalance: false,
      today: '2026-12-23',
    })
  })
})

describe('isInList', () => {
  const treatment = {
    patient_id: 'ana', patient: { first_name: 'Ana', last_name: 'Núñez' }, service_id: 'resin', service: { name: 'Resina' },
    treatment_date: '2026-12-24', status: 'completed', price_cents: 80000, pending_balance_cents: 0,
  }
  const isShown = (address: string, patientId?: string) => isInList(treatment, readListState(address), { today: '2026-12-24', patientId })

  it.each([
    '', 'status=completed', 'type=treatments', 'q=nunez resina', 'from=2026-12-24&to=2026-12-24', 'service=resin,crown', 'min=800&max=800',
    // It is in some of its pages
    'page=3',
  ])('shows it with "%s"', (address) => {
    expect(isShown(address)).toBe(true)
    expect(isShown(address, 'ana')).toBe(true)
  })

  it.each([
    'status=pending', 'type=appointments', 'q=eva', 'to=2026-12-23', 'service=crown', 'patients=eva', 'max=500', 'balance=1',
  ])('hides it with "%s"', (address) => {
    expect(isShown(address)).toBe(false)
  })

  it('hides it in the list of somebody else', () => {
    expect(isShown('', 'eva')).toBe(false)
  })
})
