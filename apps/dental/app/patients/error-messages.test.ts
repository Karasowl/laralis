import { createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { describePatientError, getPatientFieldError } from './error-messages'

// The shared setup mocks next-intl; here the real messages are under test
vi.unmock('next-intl')

const translator = (locale: 'es' | 'en') =>
  createTranslator({ locale, messages: (locale === 'es' ? es : en) as any }) as any

const describeIn = (locale: 'es' | 'en') => (status: number, body: object) =>
  describePatientError(translator(locale), status, body, 'GENERAL')

describe('describePatientError', () => {
  const inSpanish = describeIn('es')

  it('names the patient that already has that name', () => {
    expect(inSpanish(409, { code: 'DUPLICATE_PATIENT_NAME', data: { name: 'Ana Luz' } })).toContain('"Ana Luz"')
    expect(inSpanish(409, { code: 'DUPLICATE_PATIENT_EMAIL' })).toContain('email')
  })

  it('counts what stops a patient from being deleted', () => {
    const text = inSpanish(409, { code: 'patient_in_use', records: { treatments: 3, prescriptions: 1 } })
    expect(text).toContain('3 tratamientos')
    expect(text).toContain('1 receta')
  })

  it('says what is wrong with a field', () => {
    expect(inSpanish(400, { code: 'invalid_data', field: 'birth_date' })).toBe(es.patients.errors.birth_date_invalid)
    expect(inSpanish(400, { code: 'invalid_data', field: 'gender' })).toBe('GENERAL')
  })

  it('never shows an internal code, in either language', () => {
    const codes = ['DUPLICATE_PATIENT_NAME', 'DUPLICATE_PATIENT_EMAIL', 'patient_in_use', 'patient_not_found', 'other']
    for (const locale of ['es', 'en'] as const) {
      for (const code of codes) {
        expect(describeIn(locale)(409, { code })).not.toMatch(/_|patients\./)
      }
    }
  })

  it('explains a missing permission', () => {
    expect(inSpanish(403, { code: 'patient_in_use' })).toBe(es.permissions.denied.description)
  })
})

describe('getPatientFieldError', () => {
  it('points to the field to correct', () => {
    expect(getPatientFieldError({ code: 'DUPLICATE_PATIENT_EMAIL' })?.field).toBe('email')
    // A name can be shared, so it is asked instead
    expect(getPatientFieldError({ code: 'DUPLICATE_PATIENT_NAME' })).toBeNull()
    expect(getPatientFieldError({ code: 'invalid_data', field: 'email' })?.field).toBe('email')
    expect(getPatientFieldError({ code: 'invalid_data', field: 'active' })).toBeNull()
    expect(getPatientFieldError({ code: 'patient_not_found' })).toBeNull()
  })
})
