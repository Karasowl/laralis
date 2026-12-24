import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { clinic, clinicWith, day, openCalendar, openPage, server, slots, times, type Reply } from './booking-test-kit'

describe('choosing a service', () => {
  it('is done with buttons, so the keyboard reaches them', async () => {
    openPage()
    const cards = await screen.findAllByTestId('public-booking-service-card')
    expect(cards.map((card) => card.tagName)).toEqual(['BUTTON', 'BUTTON'])
    expect(cards[0].dataset.serviceName).toBe('Limpieza')
  })

  it('shows only the steps that exist', async () => {
    openPage()
    await screen.findAllByTestId('public-booking-service-card')
    const steps = screen.getByRole('list', { name: 'booking.steps.progress' })
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3)
  })

  it('says so when the clinic publishes no services', async () => {
    server.onClinic = () => ({ body: { data: { ...clinic, services: [] } } })
    openPage()
    expect(await screen.findByText('booking.errors.noServices')).toBeTruthy()
    expect(screen.getByText('Clínica Demo')).toBeTruthy()
    expect(screen.queryByText('booking.steps.selectService')).toBeNull()
    expect(screen.getByRole('link', { name: 'booking.actions.callClinic' }).getAttribute('href')).toBe('tel:5500000000')
  })
})

describe('when the clinic does not load', () => {
  it('offers to try again, and does it', async () => {
    server.onClinic = () => 'offline'
    openPage()
    const retry = await screen.findByRole('button', { name: 'booking.actions.retry' })

    server.onClinic = () => clinicWith({})
    fireEvent.click(retry)
    expect(await screen.findByText('Limpieza')).toBeTruthy()
  })

  it.each([[404, 'booking.errors.clinicNotFound'], [403, 'booking.errors.bookingDisabled']])(
    'does not offer it when trying again changes nothing (%s)',
    async (status, title) => {
      server.onClinic = () => ({ status, body: { error: 'raw english' } })
      openPage()
      expect(await screen.findByText(title)).toBeTruthy()
      expect(screen.queryByRole('button')).toBeNull()
      expect(screen.queryByText('raw english')).toBeNull()
    }
  )
})

describe('choosing the day', () => {
  it('asks for the day that was touched', async () => {
    await openCalendar()
    expect(day('2026-12-28').textContent).toBe('28')
    fireEvent.click(day('2026-12-28'))
    await waitFor(() => expect(server.asked).toEqual(['2026-12-28']))
  })

  it('goes by the clock of the clinic, where the day has not ended yet', async () => {
    // 18:30 of the 23rd in the clinic, already the 24th for whoever counts in UTC
    vi.setSystemTime(new Date('2026-12-24T00:30:00Z'))
    server.onClinic = () => clinicWith({ working_hours: { wednesday: { start: '09:00', end: '23:30' } } })
    await openCalendar()
    expect(day('2026-12-23').disabled).toBe(false)
    expect(day('2026-12-24').disabled).toBe(true)
    fireEvent.click(day('2026-12-23'))
    await waitFor(() => expect(server.asked).toEqual(['2026-12-23']))
  })

  it('turns off the days the server refuses', async () => {
    server.onClinic = () => clinicWith({ min_advance_hours: 48, max_advance_days: 0 })
    await openCalendar()
    expect(day('2026-12-23').disabled).toBe(true)
    expect(day('2026-12-28').disabled).toBe(true)
    cleanup()

    server.onClinic = () => clinicWith({ min_advance_hours: 48 })
    await openCalendar()
    expect(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26'].map((date) => day(date).disabled)).toEqual([true, true, true, true])
    expect(day('2026-12-25').disabled).toBe(false)
  })

  it('names the month buttons and says which day is chosen', async () => {
    await openCalendar()
    expect(screen.getByRole('button', { name: 'booking.actions.previousMonth' })).toBe(screen.getByTestId('public-booking-prev-month'))
    fireEvent.click(screen.getByRole('button', { name: 'booking.actions.nextMonth' }))
    fireEvent.click(day('2027-01-04'))
    expect(day('2027-01-04').getAttribute('aria-pressed')).toBe('true')
    expect(day('2027-01-05').getAttribute('aria-pressed')).toBe('false')
    expect(day('2027-01-04').getAttribute('aria-label')).toBe('lunes, 4 de enero')
  })
})

describe('times of the day', () => {
  it('never shows the times of another day', async () => {
    const waiting = new Map<string, (reply: Reply) => void>()
    server.onTimes = (url) => new Promise((resolve) => waiting.set(url.searchParams.get('date')!, resolve))
    await openCalendar()

    fireEvent.click(day('2026-12-28'))
    await waitFor(() => expect(waiting.has('2026-12-28')).toBe(true))
    fireEvent.click(day('2026-12-29'))
    await waitFor(() => expect(waiting.has('2026-12-29')).toBe(true))

    await act(async () => waiting.get('2026-12-29')!(slots('16:00')))
    expect(times()).toEqual(['16:00'])
    // The first question is answered last
    await act(async () => waiting.get('2026-12-28')!(slots('09:00')))
    expect(times()).toEqual(['16:00'])

    fireEvent.click(day('2026-12-30'))
    expect(times()).toEqual([])
    expect(screen.getByText('booking.loadingTimes')).toBeTruthy()
  })

  it.each<[string, Reply]>([['without connection', 'offline'], ['when the server fails', { status: 500, body: { error: 'Internal server error' } }]])(
    'says that they did not load and tries again %s',
    async (_name, failure) => {
      await openCalendar()
      fireEvent.click(day('2026-12-28'))
      await waitFor(() => expect(times()).toEqual(['09:00', '09:30']))

      server.onTimes = () => failure
      fireEvent.click(day('2026-12-29'))
      const retry = await screen.findByRole('button', { name: 'booking.actions.retry' })
      expect(times()).toEqual([])
      expect(screen.getByText('booking.errors.timesFailed')).toBeTruthy()

      server.onTimes = () => slots('11:00')
      fireEvent.click(retry)
      await waitFor(() => expect(times()).toEqual(['11:00']))
    }
  )

  it('says when the day has none left', async () => {
    server.onTimes = () => slots()
    await openCalendar()
    fireEvent.click(day('2026-12-28'))
    expect(await screen.findByText('booking.errors.noAvailableSlots')).toBeTruthy()
  })
})
