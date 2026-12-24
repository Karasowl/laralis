import { describe, expect, it } from 'vitest'
import {
  endsBeforeItStarts,
  inOrder,
  isListReplacedLater,
  isNumberTakenFirst,
  nextPrescriptionNumber,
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

describe('isListReplacedLater', () => {
  const rows = [
    { id: 'saved', sort_order: 0, _creationTime: 1 },
    { id: 'mine', sort_order: 0, _creationTime: 2 },
    { id: 'mine too', sort_order: 1, _creationTime: 5 },
  ]

  it('keeps the list that started last', () => {
    expect(isListReplacedLater(rows, 'mine')).toBe(false)
    const withAnother = [...rows, { id: 'theirs', sort_order: 0, _creationTime: 3 }]
    expect(isListReplacedLater(withAnother, 'mine')).toBe(true)
    expect(isListReplacedLater(withAnother, 'theirs')).toBe(false)
  })

  it('counts as replaced when somebody already removed it', () => {
    expect(isListReplacedLater(rows.slice(0, 1), 'mine')).toBe(true)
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
