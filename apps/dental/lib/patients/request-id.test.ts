// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { idFromRequest } from './request-id'

const FORM = '55555555-5555-4555-8555-555555555555'
const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-8[\da-f]{3}-[\da-f]{12}$/

describe('idFromRequest', () => {
  it('is the same for the same form of the same clinic, and for nothing else', () => {
    const id = idFromRequest('clinic-1', FORM, 0)

    expect(id).toMatch(UUID)
    expect(idFromRequest('clinic-1', FORM, 0)).toBe(id)
    expect(idFromRequest('clinic-1', FORM, 1)).not.toBe(id)
    expect(idFromRequest('clinic-2', FORM, 0)).not.toBe(id)
  })

  it.each([undefined, null, '', 'mine', 7])('is always a new one when the form does not name itself (%s)', (name) => {
    expect(idFromRequest('clinic-1', name)).not.toBe(idFromRequest('clinic-1', name))
  })
})
