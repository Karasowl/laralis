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

  it('finds a phone copied from WhatsApp or from a call, with the country the record may not have', () => {
    const eva = { id: 'e', first_name: 'Eva', last_name: 'Sol', phone: '55 1234-9876' }
    for (const copied of ['+52 55 1234 9876', '5215512349876', '\u202a+52 55 1234 9876\u202c', '55\u20111234\u20119876']) {
      expect(matchesPatientSearch(eva, copied)).toBe(true)
      expect(matchesPatientSearch(ana, copied)).toBe(false)
    }
  })

  it('finds a last name with an apostrophe, whichever way it is written', () => {
    for (const last_name of ["O'Farrill", 'O’Farrill', 'O´Farrill']) {
      for (const search of ['ofarrill', "o'farrill", 'O’FARRILL', 'o´farrill']) {
        expect(matchesPatientSearch({ first_name: 'Iris', last_name }, search)).toBe(true)
      }
    }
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
