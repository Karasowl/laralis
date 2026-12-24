import { beforeEach, describe, expect, it, vi } from 'vitest'
import { startFormRequest } from './booking-form-request'

describe('the request of a form', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('is another one until something is sent, and then the same after a reload', () => {
    const form = startFormRequest('clinic-1')
    expect(startFormRequest('clinic-1').id).not.toBe(form.id)

    expect([form.nextTry(), form.nextTry()]).toEqual([1, 2])
    const reloaded = startFormRequest('clinic-1')
    expect(reloaded.id).toBe(form.id)
    expect(reloaded.nextTry()).toBe(3)
    expect(startFormRequest('clinic-2').id).not.toBe(form.id)
  })

  it('is over once the person knows it was saved', () => {
    const form = startFormRequest('clinic-1')
    form.nextTry()
    form.finish()
    expect(startFormRequest('clinic-1').id).not.toBe(form.id)
  })

  it('still counts the tries when the browser keeps nothing', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    const form = startFormRequest('clinic-1')
    expect([form.nextTry(), form.nextTry()]).toEqual([1, 2])
    expect(() => form.finish()).not.toThrow()
    blocked.mockRestore()
  })
})
