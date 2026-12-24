import { describe, expect, it } from 'vitest'
import { describeTreatmentError, isMissingSetup } from './error-messages'

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${JSON.stringify(values)}` : key

describe('describeTreatmentError', () => {
  it('says which appointment is in the way', () => {
    const body = {
      code: 'appointment_conflict',
      conflicts: [{ startTime: '10:00:00', patientName: 'Ana Ruiz' }],
    }

    expect(describeTreatmentError(t, 409, body, 'general')).toBe(
      'treatments.errors.appointmentConflict {"time":"10:00","patient":"Ana Ruiz"}'
    )
  })

  it('does not leave a hole when the other appointment has no name', () => {
    const body = { code: 'appointment_conflict', conflicts: [{ startTime: '10:00', patientName: '' }] }

    expect(describeTreatmentError(t, 409, body, 'general')).toContain('treatments.errors.anotherPatient')
  })

  it('says how much is owed now when the balance is another one', () => {
    expect(describeTreatmentError(t, 409, { code: 'balance_changed', balance_cents: 35000 }, 'general')).toBe(
      'treatments.errors.balanceChanged {"amount":"$350.00"}'
    )
  })

  it('says how much is given back now when what was paid is something else', () => {
    const body = { code: 'paid_changed', price_cents: 60000, balance_cents: 10000 }

    expect(describeTreatmentError(t, 409, body, 'general')).toBe('treatments.errors.paidChanged {"amount":"$500.00"}')
  })

  it('never shows the raw code of the server', () => {
    expect(describeTreatmentError(t, 500, { code: 'something_new' }, 'general')).toBe('general')
    expect(describeTreatmentError(t, 500, {}, 'general')).toBe('general')
    expect(describeTreatmentError(t, 403, {}, 'general')).toBe('permissions.denied.description')
  })
})

describe('isMissingSetup', () => {
  it('tells apart what is fixed in the clinic settings', () => {
    expect(isMissingSetup('cost_per_minute_missing')).toBe(true)
    expect(isMissingSetup('appointment_conflict')).toBe(false)
    expect(isMissingSetup(undefined)).toBe(false)
  })
})
