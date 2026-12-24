import { describe, expect, it } from 'vitest'
import { createLeadConversion } from './lead-conversion'

const patients = [
  { id: 'mother', phone: '55 1234 5678' },
  { id: 'daughter', phone: '+52 55 1234 5678' },
  { id: 'booked', phone: '5599998888' },
]
const { cameOn, isConverted, isLead } = createLeadConversion(patients, new Map([['mother', '2026-05-03'], ['daughter', '2026-04-20']]))

describe('createLeadConversion', () => {
  it('converts a contact the day that the patient they became first came', () => {
    expect(cameOn({ status: 'converted', converted_patient_id: 'mother', phone: '5512345678' })).toBe('2026-05-03')
    expect(isConverted({ converted_patient_id: 'mother' })).toBe(true)
  })

  it('does not convert who was registered and never came, also when a relative with the same phone did', () => {
    const lead = { status: 'converted', converted_patient_id: 'booked', phone: '5512345678' }
    expect(isConverted(lead)).toBe(false)
    // They wrote and were registered, so they still count among the ones who asked
    expect(isLead(lead, '2026-12-01')).toBe(true)
  })

  it('looks for the phone when nobody linked the contact, or its patient was deleted', () => {
    expect(cameOn({ status: 'new', phone: '+525512345678' })).toBe('2026-04-20')
    expect(cameOn({ status: 'converted', converted_patient_id: 'deleted', phone: '5512345678' })).toBe('2026-04-20')
    expect(isConverted({ status: 'converted', converted_patient_id: 'deleted', phone: null })).toBe(false)
  })

  it('does not take for a contact the patient who had already come', () => {
    expect(isLead({ status: 'new', phone: '5512345678' }, '2026-04-20')).toBe(true)
    expect(isLead({ status: 'new', phone: '5512345678' }, '2026-04-21')).toBe(false)
  })
})
