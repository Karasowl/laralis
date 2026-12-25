import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getContact, parseReceipt, readReceiptText, saveReceipt, type BookingReceipt } from './booking-receipt'

const receipt: BookingReceipt = {
  service: 'Limpieza',
  date: '2026-12-28',
  time: '09:00',
  contact: 'phone',
  clinicName: 'Clínica Demo',
  clinicAddress: null,
  clinicPhone: null,
  clinicMessage: null,
}

describe('booking receipt', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('survives a reload of the confirmation', () => {
    saveReceipt('booking-1', receipt)
    expect(parseReceipt(readReceiptText('booking-1'))).toEqual(receipt)
  })

  it('belongs to one request only', () => {
    saveReceipt('booking-1', receipt)
    expect(parseReceipt(readReceiptText('booking-2'))).toBeNull()
    expect(parseReceipt('{broken')).toBeNull()
  })

  it('does not stop the booking when the browser keeps nothing', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    expect(() => saveReceipt('booking-1', receipt)).not.toThrow()
    blocked.mockRestore()
  })

  it('knows how the clinic can reach the person', () => {
    expect(getContact({ phone: '5500000001', email: 'a@b.co' })).toBe('both')
    expect(getContact({ phone: '5500000001', email: '' })).toBe('phone')
    expect(getContact({ phone: '', email: 'a@b.co' })).toBe('email')
    expect(getContact({ phone: '', email: '' })).toBe('none')
  })
})
