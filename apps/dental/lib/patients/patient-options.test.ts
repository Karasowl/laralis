import { describe, expect, it } from 'vitest'
import { personName, toPatientOptions } from './patient-options'

const labels = (...patients: object[]) =>
  toPatientOptions(patients.map((patient, index) => ({ id: `p${index}`, ...patient }))).map(({ label }) => label)

describe('personName', () => {
  it('does not write "undefined" or "null" when a name is missing', () => {
    expect(personName({ first_name: 'Ana', last_name: null })).toBe('Ana')
    expect(personName({ first_name: ' Ana ', last_name: undefined })).toBe('Ana')
    expect(personName({ first_name: 'Ana', last_name: 'Luz' })).toBe('Ana Luz')
    expect(personName(null)).toBe('')
  })
})

describe('the patients to choose from', () => {
  it('are shown by their name, in the order they come', () => {
    expect(toPatientOptions([
      { id: 'p1', first_name: ' Pablo ', last_name: null, phone: '722 555 0101' },
      { id: 'p2', first_name: 'Ana', last_name: 'Sol' },
    ])).toEqual([{ value: 'p1', label: 'Pablo' }, { value: 'p2', label: 'Ana Sol' }])
  })

  it('say which is which when two are called the same', () => {
    expect(labels(
      { first_name: 'Ana', last_name: 'Peña', phone: '722 555 0101' },
      { first_name: 'ana', last_name: 'pena', phone: null, email: 'ana@demo.test' },
      { first_name: 'Ana', last_name: 'Peña' },
      { first_name: 'Ana', last_name: 'Sol', phone: '722 555 0102' },
    )).toEqual(['Ana Peña (722 555 0101)', 'ana pena (ana@demo.test)', 'Ana Peña', 'Ana Sol'])
  })
})
