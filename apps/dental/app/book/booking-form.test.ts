import { describe, expect, it } from 'vitest'
import { createBookingFormSchema } from './booking-form'

const valid = { name: 'Ana Prueba', email: '', phone: '55 0000 0001', notes: '' }

function errorsOf(values: Partial<typeof valid>, config: { require_phone?: boolean; require_notes?: boolean } = {}) {
  const result = createBookingFormSchema(config).safeParse({ ...valid, ...values })
  if (result.success) return {}
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]))
}

describe('booking form', () => {
  it('asks for a name, and a space is not a name', () => {
    expect(errorsOf({ name: '' })).toEqual({ name: 'booking.errors.nameRequired' })
    expect(errorsOf({ name: '   ' })).toEqual({ name: 'booking.errors.nameRequired' })
    expect(errorsOf({ name: 'x'.repeat(256) })).toEqual({ name: 'booking.errors.nameTooLong' })
    expect(errorsOf({})).toEqual({})
  })

  it('asks for a phone or an email, whichever they want', () => {
    expect(errorsOf({ phone: '' })).toEqual({ email: 'booking.errors.contactRequired' })
    expect(errorsOf({ phone: '  ', email: ' ', name: '' })).toEqual({
      name: 'booking.errors.nameRequired',
      email: 'booking.errors.contactRequired',
    })
    expect(errorsOf({ phone: '', email: ' ana@laralis.test ' })).toEqual({})
    expect(errorsOf({ phone: '55 0000 0001' })).toEqual({})
  })

  it('does not take half an email for one', () => {
    expect(errorsOf({ email: 'ana@' })).toEqual({ email: 'booking.errors.emailInvalid' })
    expect(errorsOf({ email: 'ana@', phone: '' })).toEqual({ email: 'booking.errors.emailInvalid' })
  })

  it('asks for the phone and the notes when the clinic does', () => {
    const strict = { require_phone: true, require_notes: true }
    expect(errorsOf({ phone: '', email: 'ana@laralis.test' }, strict)).toEqual({
      phone: 'booking.errors.phoneRequired',
      notes: 'booking.errors.notesRequired',
    })
    // The phone is what is missing, and one message is enough to say it
    expect(errorsOf({ phone: '', notes: 'Me duele una muela' }, strict)).toEqual({ phone: 'booking.errors.phoneRequired' })
    expect(errorsOf({ notes: 'Me duele una muela' }, strict)).toEqual({})
  })

  it('checks a phone that was typed even when it is optional', () => {
    expect(errorsOf({ phone: '123' })).toEqual({ phone: 'booking.errors.phoneInvalid' })
    expect(errorsOf({ phone: 'no tengo' })).toEqual({ phone: 'booking.errors.phoneInvalid' })
    expect(errorsOf({ phone: `55 0000 0001 ${'x'.repeat(50)}` })).toEqual({ phone: 'booking.errors.phoneInvalid' })
    expect(errorsOf({ phone: '551234987' })).toEqual({ phone: 'booking.errors.phoneInvalid' })
    expect(errorsOf({ phone: '+52 (55) 0000-0001' })).toEqual({})
  })

  it('says that the notes are too long instead of cutting them', () => {
    expect(errorsOf({ notes: 'x'.repeat(1001) })).toEqual({ notes: 'booking.errors.notesTooLong' })
    expect(errorsOf({ notes: 'x'.repeat(1000) })).toEqual({})
  })

  it('sends what was typed without the spaces around it', () => {
    expect(createBookingFormSchema({}).parse({ name: ' Ana ', email: ' a@b.co ', phone: ' 5500000001 ', notes: ' hola ' }))
      .toEqual({ name: 'Ana', email: 'a@b.co', phone: '5500000001', notes: 'hola' })
  })
})
