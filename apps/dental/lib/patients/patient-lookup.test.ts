import { describe, expect, it } from 'vitest'
import { findDuplicatePatient, matchesPatientSearch } from './patient-lookup'

const ana = { id: 'a', first_name: 'Ana María', last_name: 'Núñez Peña', email: 'ana@demo.test', phone: '+52 722 123 4567' }
const beto = { id: 'b', first_name: 'Beto', last_name: 'Sol', email: null, phone: null }

describe('patient search', () => {
  const found = (search: string) => [ana, beto].filter((patient) => matchesPatientSearch(patient, search)).map(({ id }) => id)

  it('finds the full name, in any order and without accents', () => {
    expect(found('ana maria nunez')).toEqual(['a'])
    expect(found('Núñez Ana')).toEqual(['a'])
    expect(found('NUNEZ')).toEqual(['a'])
  })

  it('finds the email and the phone, however it was typed', () => {
    expect(found('ana@demo')).toEqual(['a'])
    expect(found('7221234567')).toEqual(['a'])
    expect(found('722 123')).toEqual(['a'])
  })

  it('returns everybody without a search and nobody when nothing matches', () => {
    expect(found('  ')).toEqual(['a', 'b'])
    expect(found('ana sol')).toEqual([])
  })
})

describe('duplicated patients', () => {
  it('says which field is repeated', () => {
    expect(findDuplicatePatient([ana, beto], { email: 'ANA@demo.test ' })?.code).toBe('DUPLICATE_PATIENT_EMAIL')
    expect(findDuplicatePatient([ana, beto], { first_name: 'beto ', last_name: ' SOL' })?.code).toBe('DUPLICATE_PATIENT_NAME')
    expect(findDuplicatePatient([ana, beto], { first_name: 'Beto', last_name: 'Sol', email: 'ana@demo.test' })?.code)
      .toBe('DUPLICATE_PATIENT_EMAIL')
  })

  it('does not compare a patient with itself nor empty fields', () => {
    expect(findDuplicatePatient([ana, beto], { first_name: 'Beto', last_name: 'Sol' }, 'b')).toBeNull()
    expect(findDuplicatePatient([ana, beto], { email: '' })).toBeNull()
    expect(findDuplicatePatient([ana, beto], {})).toBeNull()
  })
})
