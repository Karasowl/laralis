import { describe, expect, it } from 'vitest'
import { findPatientByContact } from './contact-match'

const patients = [
  { id: 'empty', first_name: null, last_name: null, email: null, phone: null },
  { id: 'rosa', first_name: 'María Rosa', last_name: 'Pérez', email: 'Rosa.Perez@Example.com', phone: '+52 722 555 0101' },
  { id: 'luis', first_name: 'Luis', last_name: 'Gómez', email: '', phone: '(722) 555-0102' },
]
const find = (name: string, contact: { email?: string | null; phone?: string | null }) =>
  findPatientByContact(patients, { name, ...contact })?.id ?? null

describe('findPatientByContact', () => {
  it('ignores case and spaces in the email', () => {
    expect(find('Rosa', { email: ' rosa.perez@example.com ' })).toBe('rosa')
  })

  it('ignores the country code and the format of the phone', () => {
    expect(find('Rosa', { phone: '7225550101' })).toBe('rosa')
    expect(find('Luis Gómez', { phone: '+52 1 722 555 0102' })).toBe('luis')
  })

  it('knows any of the numbers of a record that has two', () => {
    const olga = { first_name: 'Olga', last_name: 'Quintana', phone: '55 3000 0001 / 55 9999 8888' }
    const found = (phone: string) => findPatientByContact([olga], { name: 'Olga Quintana', phone })
    expect(found('5530000001')).toBe(olga)
    expect(found('+52 55 9999 8888')).toBe(olga)
    expect(found('5500010000')).toBeNull()
  })

  it('ignores accents, capital letters and the names that were left out', () => {
    expect(find('MARIA PEREZ', { phone: '7225550101' })).toBe('rosa')
    expect(find('rosa', { phone: '7225550101' })).toBe('rosa')
  })

  it.each([
    ["Daniel D'Acosta", 'Daniel D’Acosta'],
    ['Rosa García-Núñez', 'Rosa Garcia Nuñez'],
    ['Ma. José Ruiz', 'Ma José Ruiz'],
  ])('knows %s written as %s', (first_name, name) => {
    expect(findPatientByContact([{ first_name, phone: '5505051011' }], { name, phone: '55 0505 1011' })).not.toBeNull()
  })

  it('is enough with the phone when the email is another one', () => {
    expect(find('Luis', { email: 'someone.else@example.com', phone: '7225550102' })).toBe('luis')
  })

  it('does not take a relative for the patient whose phone and email they use', () => {
    expect(find('Pedro Pérez', { email: 'rosa.perez@example.com', phone: '7225550101' })).toBeNull()
  })

  it('never matches a patient without data against an empty request', () => {
    expect(find('Rosa', {})).toBeNull()
    expect(find('', { email: ' ', phone: '' })).toBeNull()
  })

  describe('in a family that shares a phone', () => {
    const phone = '722 555 0199'
    const among = (names: Array<[string, string]>, asking: string) => findPatientByContact(
      names.map(([first_name, last_name]) => ({ first_name, last_name, phone })), { name: asking, phone }
    )
    const isKnown = (first: string, last: string, asking: string) => among([[first, last]], asking) !== null

    it('does not mix two who only have some words in common', () => {
      expect(isKnown('Ana', 'López Ruiz', 'Ana Martínez López')).toBe(false)
      expect(isKnown('María Elena', 'Ruiz Soto', 'María José Torres Ruiz')).toBe(false)
      expect(isKnown('José Luis', 'Pérez', 'José Antonio Pérez')).toBe(false)
      expect(isKnown('María', 'Santiago', 'Santiago López')).toBe(false)
      expect(isKnown('Marta', 'Ramírez', 'Ramírez Hugo')).toBe(false)
    })

    it('does not take a last name for a first one', () => {
      expect(isKnown('María', 'Santiago', 'Santiago')).toBe(false)
      expect(isKnown('Marta', 'Ramírez', 'Ramírez')).toBe(false)
    })

    it('knows who writes their name short, long or the other way around', () => {
      expect(isKnown('Ana', 'López Ruiz', 'Ana López')).toBe(true)
      expect(isKnown('Ana', 'López', 'Ana María López Ruiz')).toBe(true)
      expect(isKnown('Hugo', 'Ramírez', 'Ramírez Hugo')).toBe(true)
      expect(isKnown('Pedro', 'Sáenz', 'Dr. Pedro Sáenz')).toBe(true)
    })

    it('takes the one with that whole name before one who looks like it', () => {
      const family: Array<[string, string]> = [['Ana', 'López Ruiz'], ['Ana', 'López']]
      expect(among(family, 'Ana López')).toMatchObject({ last_name: 'López' })
    })

    it('counts a last name as many times as it is written', () => {
      expect(isKnown('Ana', 'López López', 'Ana Ruiz López')).toBe(false)
      expect(isKnown('Ana', 'Ruiz López', 'Ana López López')).toBe(false)
      expect(isKnown('Ana', 'López López', 'Ana López')).toBe(true)
      const family: Array<[string, string]> = [['Ana', 'López López'], ['Ana', 'Ruiz López']]
      expect(among(family, 'Ana Ruiz López')).toMatchObject({ last_name: 'Ruiz López' })
    })

    it('takes nobody when it could be two of them', () => {
      expect(among([['Ana', 'López Ruiz'], ['Ana', 'Ruiz Mora']], 'Ana')).toBeNull()
    })
  })
})
