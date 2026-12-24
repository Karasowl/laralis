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

  it('ignores accents, capital letters and the names that were left out', () => {
    expect(find('MARIA PEREZ', { phone: '7225550101' })).toBe('rosa')
    expect(find('rosa', { phone: '7225550101' })).toBe('rosa')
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
})
