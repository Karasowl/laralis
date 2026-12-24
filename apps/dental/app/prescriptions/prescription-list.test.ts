import { describe, expect, it } from 'vitest'
import type { Patient, Prescription } from '@/lib/types'
import {
  formatDay,
  personName,
  searchPrescriptions,
  sortedMedications,
  toListQuery,
  toPatientOptions,
  toPrescriptionRows,
} from './prescription-list'

const prescription = (changes: object = {}) => ({
  id: 'rx-1',
  prescription_number: '2026-00012',
  prescription_date: '2026-12-24',
  diagnosis: 'Infección en molar',
  status: 'active',
  patient: { id: 'p1', first_name: 'Begoña', last_name: 'Ávila' },
  items: [{ id: 'i1', medication_name: 'Amoxicilina', sort_order: 0 }],
  ...changes,
}) as unknown as Prescription

describe('personName', () => {
  it('does not write "undefined" or "null" when a name is missing', () => {
    expect(personName({ first_name: 'Ana', last_name: null })).toBe('Ana')
    expect(personName({ first_name: ' Ana ', last_name: undefined })).toBe('Ana')
    expect(personName({ first_name: 'Ana', last_name: 'Luz' })).toBe('Ana Luz')
    expect(personName(null)).toBe('')
  })
})

describe('toPatientOptions', () => {
  it('puts the patients in alphabetical order, also the ones with accents', () => {
    const patients = [
      { id: 'p1', first_name: 'Pablo', last_name: 'Luz' },
      { id: 'p2', first_name: 'Óscar', last_name: null },
      { id: 'p3', first_name: 'Ana', last_name: 'Sol' },
    ] as unknown as Patient[]

    expect(toPatientOptions(patients)).toEqual([
      { value: 'p3', label: 'Ana Sol' },
      { value: 'p2', label: 'Óscar' },
      { value: 'p1', label: 'Pablo Luz' },
    ])
  })
})

describe('formatDay', () => {
  it('shows the day that was saved, not the one before', () => {
    expect(formatDay('2026-12-24', 'es')).toMatch(/^24 dic\.? 2026$/)
    expect(formatDay('2026-12-24', 'en')).toBe('Dec 24, 2026')
    expect(formatDay('2026-12-24T00:00:00.000Z', 'en')).toBe('Dec 24, 2026')
  })

  it('says there is no date instead of "Invalid Date"', () => {
    expect(formatDay('24/12/2026', 'es')).toBeNull()
    expect(formatDay('', 'es')).toBeNull()
    expect(formatDay(null, 'es')).toBeNull()
  })
})

describe('sortedMedications', () => {
  it('puts them in the order they were written', () => {
    const { items } = prescription({ items: [{ id: 'b', sort_order: 1 }, { id: 'a', sort_order: 0 }] })

    expect(sortedMedications({ items }).map((item) => item.id)).toEqual(['a', 'b'])
    expect(sortedMedications({ items: undefined })).toEqual([])
  })
})

describe('searchPrescriptions', () => {
  const rows = toPrescriptionRows([
    prescription(),
    prescription({
      id: 'rx-2',
      prescription_number: '2026-00013',
      diagnosis: null,
      patient: { id: 'p2', first_name: 'Omar', last_name: null, phone: '722 555 0101' },
      items: [{ id: 'i2', medication_name: 'Ibuprofeno', sort_order: 0 }],
    }),
    prescription({ id: 'rx-3', prescription_number: '2026-00014', diagnosis: null, patient: null, items: [] }),
  ])
  const found = (search: string) => searchPrescriptions(rows, search).map((row) => row.id)

  it('finds by number, patient, diagnosis and medication, with or without accents', () => {
    expect(found('00012')).toEqual(['rx-1'])
    expect(found('BEGONA avila')).toEqual(['rx-1'])
    expect(found('infeccion')).toEqual(['rx-1'])
    expect(found('ibuprofeno')).toEqual(['rx-2'])
    expect(found('omar ibu')).toEqual(['rx-2'])
  })

  it('finds by the phone of the patient, however it is written', () => {
    expect(found('7225550101')).toEqual(['rx-2'])
    expect(found('555-0101')).toEqual(['rx-2'])
  })

  it('shows them all without a search and none when nothing matches', () => {
    expect(found('  ')).toEqual(['rx-1', 'rx-2', 'rx-3'])
    expect(found('clindamicina')).toEqual([])
    expect(found('null')).toEqual([])
  })

  it('gives each column its own value to sort by', () => {
    expect(rows.map((row) => row.medicationCount)).toEqual([1, 1, 0])
    expect(rows.map((row) => row.patientSort)).toEqual(['begona avila', 'omar', ''])
  })
})

describe('toListQuery', () => {
  it('leaves out what is not filtered', () => {
    expect(toListQuery({ status: '', patientId: '', startDate: '', endDate: '' })).toEqual({})
    expect(toListQuery({ status: 'cancelled', patientId: 'p1', startDate: '2026-12-01', endDate: '2026-12-31' }))
      .toEqual({ status: 'cancelled', patientId: 'p1', startDate: '2026-12-01', endDate: '2026-12-31' })
  })

  it('waits until the year is complete to ask for the list', () => {
    expect(toListQuery({ status: '', patientId: '', startDate: '0002-12-01', endDate: '0202-12-31' })).toEqual({})
  })
})
