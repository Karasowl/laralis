import { describe, expect, it } from 'vitest'
import { describePrescriptionError } from './error-messages'

const t = (key: string) => key

describe('describePrescriptionError', () => {
  it('gives the reason the server found, in the words of the screen', () => {
    expect(describePrescriptionError(t, 404, { code: 'patient_not_found' }, 'general'))
      .toBe('prescriptions.errors.patient_not_found')
    expect(describePrescriptionError(t, 409, { code: 'prescription_closed' }, 'general'))
      .toBe('prescriptions.errors.prescription_closed')
  })

  it('says it when the person has no permission, or is no longer signed in', () => {
    expect(describePrescriptionError(t, 403, {}, 'general')).toBe('permissions.denied.description')
    expect(describePrescriptionError(t, 401, { }, 'general')).toBe('treatments.errors.sessionEnded')
  })

  it('gives the general message when there is no reason it knows', () => {
    expect(describePrescriptionError(t, 500, {}, 'general')).toBe('general')
    expect(describePrescriptionError(t, 400, { code: 'something_new' }, 'general')).toBe('general')
    expect(describePrescriptionError(t, 500, null, 'general')).toBe('general')
  })
})
