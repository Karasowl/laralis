import { describe, expect, it } from 'vitest'
import { getTelHref, getWhatsAppHref } from './phone-links'

describe('getTelHref', () => {
  it('dials a local number as it is written', () => {
    expect(getTelHref('722 555 0101')).toBe('tel:7225550101')
    expect(getTelHref('(722) 555-0101')).toBe('tel:7225550101')
  })

  it('keeps the country code of an international number', () => {
    expect(getTelHref('+52 722 555 0101')).toBe('tel:+527225550101')
    expect(getTelHref('52 722 555 0101')).toBe('tel:+527225550101')
    expect(getTelHref('+1 305 555 0101')).toBe('tel:+13055550101')
  })

  it('drops the old prefixes, which no longer connect', () => {
    expect(getTelHref('044 722 555 0101')).toBe('tel:7225550101')
    expect(getTelHref('01 722 555 0101')).toBe('tel:7225550101')
    expect(getWhatsAppHref('044 722 555 0101')).toBe('https://wa.me/527225550101')
  })

  it('calls the first number when the field has two, or an extension', () => {
    expect(getTelHref('7225550101 / 5512340000')).toBe('tel:7225550101')
    expect(getTelHref('722 555 0101 ext 12')).toBe('tel:7225550101')
    expect(getTelHref('casa 555 0101, cel 55 1234 0000')).toBe('tel:5512340000')
    expect(getWhatsAppHref('7225550101, 5512340000')).toBe('https://wa.me/527225550101')
    expect(getTelHref('72255501015512340000333')).toBeNull()
    expect(getWhatsAppHref('72255501015512340000333')).toBeNull()
  })

  it('has nothing to dial without digits', () => {
    expect(getTelHref('no tiene')).toBeNull()
    expect(getTelHref(null)).toBeNull()
  })
})

describe('getWhatsAppHref', () => {
  it('adds the code of Mexico to a local number', () => {
    expect(getWhatsAppHref('722 555 0101')).toBe('https://wa.me/527225550101')
  })

  it('does not repeat the country code', () => {
    expect(getWhatsAppHref('+52 722 555 0101')).toBe('https://wa.me/527225550101')
    expect(getWhatsAppHref('+1 305 555 0101')).toBe('https://wa.me/13055550101')
  })

  it('carries the message with its accents', () => {
    expect(getWhatsAppHref('7225550101', '¿Cómo estás?')).toBe(
      'https://wa.me/527225550101?text=%C2%BFC%C3%B3mo%20est%C3%A1s%3F'
    )
  })

  it('has nobody to write to without a full number', () => {
    expect(getWhatsAppHref('555 0101')).toBeNull()
    expect(getWhatsAppHref('')).toBeNull()
  })
})
