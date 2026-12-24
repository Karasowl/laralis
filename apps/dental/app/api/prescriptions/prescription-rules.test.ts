import { describe, expect, it } from 'vitest'
import {
  currentItems,
  endsBeforeItStarts,
  inOrder,
  isNumberTakenFirst,
  matchesFilters,
  nextPrescriptionNumber,
  shownStatus,
  type Row,
} from './prescription-rules'

const numbered = (...numbers: unknown[]) => numbers.map((prescription_number) => ({ prescription_number }))

describe('nextPrescriptionNumber', () => {
  it('follows the highest one of the year, whatever the order and the gaps', () => {
    expect(nextPrescriptionNumber([], '2026')).toBe('2026-00001')
    expect(nextPrescriptionNumber(numbered('2026-00012', '2026-00003', '2025-00099'), '2026')).toBe('2026-00013')
    expect(nextPrescriptionNumber(numbered('2026-00012'), '2027')).toBe('2027-00001')
    expect(nextPrescriptionNumber(numbered('2026-99999'), '2026')).toBe('2026-100000')
  })

  it('does not count the ones written in another way', () => {
    expect(nextPrescriptionNumber(numbered(null, undefined, 20, 'RX-9', '2026-', '2026-x'), '2026')).toBe('2026-00001')
  })
})

describe('shownStatus', () => {
  const lastDay = '2026-12-08'

  it('is expired from the day after the last one it is valid', () => {
    expect(shownStatus({ status: 'active', valid_until: lastDay }, '2026-12-08')).toBe('active')
    expect(shownStatus({ status: 'active', valid_until: lastDay }, '2026-12-09')).toBe('expired')
    expect(shownStatus({ status: 'active', valid_until: `${lastDay}T00:00:00.000Z` }, '2026-12-08')).toBe('active')
  })

  it('stays active without a last day, or with one that is not a date', () => {
    for (const valid_until of [undefined, null, '', '08/12/2025', '2025']) {
      expect(shownStatus({ status: 'active', valid_until }, '2026-12-09')).toBe('active')
    }
  })

  it('leaves the rest as they were saved', () => {
    for (const status of ['cancelled', 'dispensed', 'expired']) {
      expect(shownStatus({ status, valid_until: lastDay }, '2026-12-24')).toBe(status)
    }
  })

  it('is the one the filter looks for', () => {
    const row = { status: 'active', valid_until: lastDay }
    const found = (status: string, today: string) => matchesFilters(row, { status }, today)

    expect([found('active', '2026-12-08'), found('expired', '2026-12-08')]).toEqual([true, false])
    expect([found('active', '2026-12-09'), found('expired', '2026-12-09')]).toEqual([false, true])
  })
})

describe('isNumberTakenFirst', () => {
  const row = (id: string, savedAt: number, number = '2026-00001') => ({ id, _creationTime: savedAt, prescription_number: number })

  it('leaves the number to the prescription saved first', () => {
    const rows = [row('late', 2), row('early', 1), row('other', 0, '2026-00002')]
    expect(isNumberTakenFirst(rows, 'early')).toBe(false)
    expect(isNumberTakenFirst(rows, 'late')).toBe(true)
    expect(isNumberTakenFirst(rows, 'other')).toBe(false)
  })

  it('always picks one when both were saved at the same time', () => {
    const rows = [row('b', 1), row('a', 1)]
    expect([isNumberTakenFirst(rows, 'a'), isNumberTakenFirst(rows, 'b')]).toEqual([false, true])
  })
})

describe('currentItems', () => {
  const items = [
    { id: 'two', prescription_id: 'rx', sort_order: 1 },
    { id: 'one', prescription_id: 'rx', sort_order: 0 },
    { id: 'removed', prescription_id: 'rx', sort_order: 0 },
    { id: 'foreign', prescription_id: 'another', sort_order: 0 },
  ]
  const idsOf = (prescription: Row) => currentItems(prescription, items).map((item) => item.id)

  it('are the ones the prescription says, in order', () => {
    expect(idsOf({ id: 'rx', item_ids: ['one', 'two'] })).toEqual(['one', 'two'])
  })

  it('are all of them when it does not say, or when it came from a copy with other ids', () => {
    expect(idsOf({ id: 'rx' })).toEqual(['one', 'removed', 'two'])
    expect(idsOf({ id: 'rx', item_ids: ['from the original'] })).toEqual(['one', 'removed', 'two'])
  })
})

it('puts the medicines in order without touching the list it receives', () => {
  const rows = [{ id: 'c', sort_order: 2 }, { id: 'a' }, { id: 'b', sort_order: '1' }, { id: 'a2', sort_order: null }]
  expect(inOrder(rows).map((row) => row.id)).toEqual(['a', 'a2', 'b', 'c'])
  expect(rows[0].id).toBe('c')
})

it('knows when a prescription ends before it starts', () => {
  expect(endsBeforeItStarts({ prescription_date: '2026-12-23', valid_until: '2026-12-22' })).toBe(true)
  expect(endsBeforeItStarts({ prescription_date: '2026-12-23', valid_until: '2026-12-23' })).toBe(false)
  expect(endsBeforeItStarts({ prescription_date: '2026-12-23', valid_until: null })).toBe(false)
})
