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

  describe('of a phone that is still being typed', () => {
    const eva = { first_name: 'Eva', last_name: 'Sol', phone: '55 7000 0001' }
    const iris = { first_name: 'Iris', last_name: 'Paz', phone: '(722) 555-0101' }
    const matches = (search: string) => [eva, iris].filter((patient) => matchesPatientSearch(patient, search))

    it('finds it after the code of the country, which the record does not have', () => {
      for (const typed of ['+52 55 7000', '\u202a+52 55 7000\u202c', '(+52) 55 7000', '52 55 7000', '5255700']) {
        expect(matches(typed)).toEqual([eva])
      }
      for (const typed of ['+52 1 722 555 01', '52 722 555 01', '521722555']) {
        expect(matches(typed)).toEqual([iris])
      }
    })

    it('finds one that starts with 52 by itself', () => {
      const luz = { first_name: 'Luz', last_name: 'Mar', phone: '521 234 5678' }
      for (const typed of ['5212345678', '521 234', '+52 521 234 5678']) {
        expect(matchesPatientSearch(luz, typed)).toBe(true)
      }
    })

    it('finds nobody while the code of the country is almost all there is', () => {
      expect(matches('+52 5')).toEqual([])
      expect(matches('52 5')).toEqual([])
    })

    it('leaves alone the code of another country', () => {
      const john = { first_name: 'John', last_name: 'Roe', phone: '+1 305 555 0101' }
      expect(matchesPatientSearch(john, '+1 305 555')).toBe(true)
      expect(matchesPatientSearch({ ...john, phone: '305 555 0101' }, '+1 305 555 0101')).toBe(true)
      expect(matches('+1 305 555')).toEqual([])
    })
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
    expect(findDuplicatePatient([ana, beto], { first_name: 'Beto', last_name: 'Sol' }, { excludeId: 'b' })).toBeNull()
    expect(findDuplicatePatient([ana, beto], { email: '' })).toBeNull()
    expect(findDuplicatePatient([ana, beto], {})).toBeNull()
  })

  it('finds everybody with that name, whichever way its accents were written', () => {
    const jose = { id: 'j', first_name: 'José', last_name: 'Pérez Nuñez' }
    const other = { id: 'k', first_name: 'JOSE', last_name: 'Perez  Nunez' }
    const found = findDuplicatePatient([ana, jose, beto, other], { first_name: 'jose', last_name: 'Pérez Núñez' })
    expect(found?.patients).toEqual([jose, other])
  })

  it('leaves the name alone once somebody said that it is another person, but not the email', () => {
    const allowed = { allowSameName: true }
    expect(findDuplicatePatient([ana, beto], { first_name: 'Beto', last_name: 'Sol' }, allowed)).toBeNull()
    expect(findDuplicatePatient([ana, beto], { first_name: 'Beto', last_name: 'Sol', email: 'ana@demo.test' }, allowed)?.code)
      .toBe('DUPLICATE_PATIENT_EMAIL')
  })
})
