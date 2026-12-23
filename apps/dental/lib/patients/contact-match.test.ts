import { describe, expect, it } from 'vitest'
import { findPatientByContact } from './contact-match'

const patients = [
  { id: 'empty', email: null, phone: null },
  { id: 'rosa', email: 'Rosa.Perez@Example.com', phone: '+52 722 555 0101' },
  { id: 'luis', email: '', phone: '(722) 555-0102' },
]
const find = (contact: { email?: string | null; phone?: string | null }) =>
  findPatientByContact(patients, contact)?.id ?? null

describe('findPatientByContact', () => {
  it('ignores case and spaces in the email', () => {
    expect(find({ email: ' rosa.perez@example.com ' })).toBe('rosa')
  })

  it('ignores the country code and the format of the phone', () => {
    expect(find({ phone: '7225550101' })).toBe('rosa')
    expect(find({ phone: '+52 1 722 555 0102' })).toBe('luis')
  })

  it('lets the email decide when there is one', () => {
    expect(find({ email: 'someone.else@example.com', phone: '7225550102' })).toBeNull()
  })

  it('never matches a patient without data against an empty request', () => {
    expect(find({})).toBeNull()
    expect(find({ email: ' ', phone: '' })).toBeNull()
  })
})
