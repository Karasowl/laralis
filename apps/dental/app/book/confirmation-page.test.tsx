import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BookingConfirmationPage from './[slug]/confirmation/page'
import { saveReceipt, type BookingReceipt } from './booking-receipt'

const redirect = vi.hoisted(() => vi.fn(() => { throw new Error('redirected') }))

vi.mock('next/navigation', () => ({ redirect }))

const receipt: BookingReceipt = {
  service: 'Limpieza',
  date: '2026-12-28',
  time: '09:00',
  contact: 'phone',
  clinicName: 'Clínica Demo',
  clinicAddress: 'Av. Juárez 10',
  clinicPhone: '55 0000 0000',
  clinicMessage: 'Llega diez minutos antes',
}

const open = (id?: string) => render(BookingConfirmationPage({ params: { slug: 'clinica-demo' }, searchParams: { id } }))

const clinic = { id: 'clinic-1', name: 'Clínica Demo', address: 'Av. Juárez 10', phone: '55 0000 0000', services: [] }
const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: clinic })))

beforeEach(() => {
  window.sessionStorage.clear()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('booking confirmation', () => {
  it('shows the request and what the clinic wrote, also after a reload', () => {
    saveReceipt('0a1b2c3d-booking', receipt)
    open('0a1b2c3d-booking')
    cleanup()
    open('0a1b2c3d-booking')

    expect(screen.getByText('Limpieza')).toBeTruthy()
    expect(screen.getByText('lunes, 28 de diciembre')).toBeTruthy()
    expect(screen.getByText('Clínica Demo')).toBeTruthy()
    expect(screen.getByText('Av. Juárez 10')).toBeTruthy()
    expect(screen.getByText('Llega diez minutos antes')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'booking.actions.callClinic' }).getAttribute('href')).toBe('tel:5500000000')
    expect(screen.getByText('0A1B2C3D')).toBeTruthy()
  })

  it('does not promise emails or reminders that nobody sends', () => {
    saveReceipt('booking-1', { ...receipt, contact: 'both' })
    open('booking-1')
    expect(screen.queryByText(/confirmation\.(email|reminder)/)).toBeNull()
    expect(screen.getByText('booking.confirmation.contactBoth')).toBeTruthy()
  })

  it('warns whoever left no way to be reached', () => {
    saveReceipt('booking-1', { ...receipt, contact: 'none' })
    open('booking-1')
    expect(screen.getByText('booking.confirmation.contactNone')).toBeTruthy()
  })

  it('says which clinic to ask where the details were not kept', async () => {
    open('booking-1')
    expect(screen.getByText('booking.confirmation.pendingDesc')).toBeTruthy()
    expect(screen.getByText('booking.confirmation.contactUnknown')).toBeTruthy()
    expect(screen.queryByText('Limpieza')).toBeNull()

    expect(await screen.findByText('Clínica Demo')).toBeTruthy()
    expect(screen.getByText('Av. Juárez 10')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'booking.actions.callClinic' }).getAttribute('href')).toBe('tel:5500000000')
  })

  it('still opens where the clinic could not be asked', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    open('booking-1')
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.getByText('booking.confirmation.contactUnknown')).toBeTruthy()
  })

  it('does not celebrate a request that was never sent', () => {
    expect(() => open()).toThrow('redirected')
    expect(redirect).toHaveBeenCalledWith('/book/clinica-demo')
  })
})
