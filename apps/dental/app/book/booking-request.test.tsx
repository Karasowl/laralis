import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translatePage } from '@/lib/patients/translated-page'
import {
  clinicWith,
  day,
  field,
  fillForm,
  openCalendar,
  pickTime,
  saved,
  server,
  slots,
  timeButton,
  times,
  type,
  type Reply,
} from './booking-test-kit'

const submit = () => fireEvent.click(screen.getByTestId('public-booking-submit'))
const confirmation = () => screen.findByTestId('public-booking-confirmation')
const address = () => window.location.pathname + window.location.search

describe('sending the request', () => {
  it('sends the chosen time and moves on to the confirmation', async () => {
    await openCalendar()
    await pickTime()
    fillForm()
    type('email', ' ana@laralis.test ')
    submit()

    // It is already on the phone, so it opens even if the connection is lost right after sending
    expect((await confirmation()).textContent).toMatch(/Limpieza.*09:00.*Clínica Demo/)
    expect(address()).toBe('/book/clinica-demo/confirmation?id=booking-1')
    expect(document.activeElement?.textContent).toBe('booking.confirmation.title')
    expect(server.sent).toEqual([{
      request_id: expect.any(String),
      attempt: 1,
      clinic_id: 'clinic-1',
      service_id: 'service-1',
      patient_name: 'Ana Prueba',
      patient_email: 'ana@laralis.test',
      patient_phone: '55 0000 0001',
      patient_notes: 'Me duele una muela',
      requested_date: '2026-12-28',
      requested_time: '09:00',
    }])
  })

  it('works with the page translated by the browser', async () => {
    const stopTranslating = translatePage()
    try {
      await openCalendar()
      fireEvent.click(day('2026-12-28'))
      await waitFor(() => expect(times()).toContain('09:00'))

      let answerTimes!: (reply: Reply) => void
      server.onTimes = () => new Promise((resolve) => { answerTimes = resolve })
      fireEvent.click(day('2026-12-29'))
      await screen.findByText('booking.loadingTimes')
      await act(async () => answerTimes(slots('11:00')))
      await screen.findByText('booking.steps.selectTime')
      fireEvent.click(timeButton('11:00'))
      await screen.findByTestId('public-booking-name')

      server.onBook = () => 'offline'
      fillForm()
      submit()
      await screen.findByRole('alert')
      server.onBook = () => saved('booking-1')
      submit()
      await confirmation()
    } finally {
      stopTranslating()
    }
  })

  it('goes out once, however many times the button is touched', async () => {
    let finish!: (reply: Reply) => void
    server.onBook = () => new Promise((resolve) => { finish = resolve })
    await openCalendar()
    await pickTime()
    fillForm()

    submit()
    submit()
    await waitFor(() => expect(server.sent).toHaveLength(1))
    expect(screen.getByTestId<HTMLButtonElement>('public-booking-submit').disabled).toBe(true)

    await act(async () => finish(saved('booking-1')))
    await confirmation()
    expect(screen.queryByTestId('public-booking-submit')).toBeNull()
    expect(server.sent).toHaveLength(1)
  })

  it('is a form, so Enter sends it', async () => {
    await openCalendar()
    await pickTime()
    fillForm()
    expect(screen.getByTestId<HTMLButtonElement>('public-booking-submit').type).toBe('submit')
    fireEvent.submit(field('name').form!)
    await waitFor(() => expect(server.sent).toHaveLength(1))
  })

  it('explains each field next to it and goes to the first one', async () => {
    server.onClinic = () => clinicWith({ require_notes: true })
    await openCalendar()
    await pickTime()
    type('name', 'Ana Prueba')
    type('email', 'ana@')
    submit()

    const message = await screen.findByText('booking.errors.emailInvalid')
    expect(field('email').getAttribute('aria-describedby')).toContain(message.id)
    expect(field('email').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(field('email'))
    expect(screen.getByText('booking.errors.phoneRequired')).toBeTruthy()
    expect(screen.getByText('booking.errors.notesRequired')).toBeTruthy()
    expect(server.sent).toHaveLength(0)
  })

  it('asks for a phone or an email, and is happy with either', async () => {
    server.onClinic = () => clinicWith({ require_phone: false })
    await openCalendar()
    await pickTime()
    expect(screen.getByText('booking.hints.contact')).toBeTruthy()
    type('name', 'Ana Prueba')
    submit()

    const message = await screen.findByText('booking.errors.contactRequired')
    for (const name of ['email', 'phone']) {
      expect(field(name).getAttribute('aria-invalid')).toBe('true')
      expect(field(name).getAttribute('aria-describedby')).toBe(message.id)
    }
    expect(document.activeElement).toBe(field('email'))
    expect(server.sent).toHaveLength(0)

    type('phone', '55 0000 0001')
    await waitFor(() => expect(screen.queryByText('booking.errors.contactRequired')).toBeNull())
    expect(field('email').getAttribute('aria-invalid')).toBe('false')

    type('phone', '')
    await screen.findByText('booking.errors.contactRequired')
    type('email', 'ana@laralis.test')
    await waitFor(() => expect(field('phone').getAttribute('aria-invalid')).toBe('false'))
    submit()
    await waitFor(() => expect(server.sent).toMatchObject([{ patient_email: 'ana@laralis.test', patient_phone: null }]))
  })

  it('keeps what was written when someone else takes the time', async () => {
    server.onBook = () => ({ status: 409, body: { error: 'This time slot is no longer available', code: 'slot_taken' } })
    await openCalendar()
    await pickTime()
    fillForm()
    server.onTimes = () => slots('09:30')
    submit()

    expect((await screen.findByRole('alert')).textContent).toBe('booking.errors.slotTaken')
    await waitFor(() => expect(times()).toEqual(['09:30']))
    expect(server.asked).toEqual(['2026-12-28', '2026-12-28'])
    expect(screen.queryByText(/no longer available/)).toBeNull()

    server.onBook = () => saved('booking-2')
    await pickTime('2026-12-28', '09:30')
    expect(screen.queryByRole('alert')).toBeNull()
    expect([field('name').value, field('phone').value, field('notes').value]).toEqual(['Ana Prueba', '55 0000 0001', 'Me duele una muela'])
    submit()
    await confirmation()
    expect(address()).toBe('/book/clinica-demo/confirmation?id=booking-2')
    expect(server.sent[1].requested_time).toBe('09:30')
  })

  it('has no way forward with the refused time', async () => {
    server.onBook = () => ({ status: 400, body: { error: 'Please select a time later', code: 'too_soon' } })
    await openCalendar()
    await pickTime()
    fillForm()
    submit()
    await screen.findByRole('alert')
    await waitFor(() => expect(window.history.state.bookingStep).toBe('datetime'))

    act(() => window.history.forward())
    await waitFor(() => expect(window.history.state.bookingStep).toBe('info'))
    expect(screen.queryByTestId('public-booking-name')).toBeNull()
    expect(day('2026-12-28').getAttribute('aria-pressed')).toBe('true')
  })

  it('stays on the form when the connection drops, ready to send again', async () => {
    server.onBook = () => 'offline'
    await openCalendar()
    await pickTime()
    fillForm()
    submit()

    expect((await screen.findByRole('alert')).textContent).toBe('booking.errors.offline')
    expect(field('name').value).toBe('Ana Prueba')
    expect(document.activeElement).toBe(screen.getByTestId('public-booking-submit'))

    server.onBook = () => saved('booking-1')
    submit()
    await confirmation()
    // The first one may have arrived. With the same name the clinic keeps only one
    expect(server.sent[1]).toMatchObject({ request_id: server.sent[0].request_id, attempt: 2 })
  })

  it('is still the same form after a reload, which is what people do without an answer', async () => {
    server.onBook = () => 'offline'
    await openCalendar()
    await pickTime()
    fillForm()
    submit()
    await screen.findByRole('alert')

    cleanup()
    server.onBook = () => saved('booking-1')
    await openCalendar()
    await pickTime()
    fillForm()
    submit()
    await confirmation()

    expect(server.sent[1]).toMatchObject({ request_id: server.sent[0].request_id, attempt: 2 })
  })

  it('asks for the times as the same form, so their own request does not hide the one they chose', async () => {
    const forms: Array<string | null> = []
    server.onTimes = (url) => {
      forms.push(url.searchParams.get('request_id'))
      return slots('09:00')
    }
    server.onBook = () => 'offline'
    await openCalendar()
    await pickTime()
    fillForm()
    submit()
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'booking.actions.back' }))
    await waitFor(() => expect(forms).toHaveLength(2))
    expect(forms).toEqual([server.sent[0].request_id, server.sent[0].request_id])
  })
})

describe('after sending it', () => {
  const send = async () => {
    await openCalendar()
    await pickTime()
    fillForm()
    submit()
    await confirmation()
  }

  it('going back does not send it again: it starts another one, and going forward returns to it', async () => {
    await send()

    act(() => window.history.back())
    const cards = await screen.findAllByTestId('public-booking-service-card')
    expect(cards.map((card) => card.getAttribute('aria-pressed'))).toEqual(['false', 'false'])

    act(() => window.history.forward())
    await confirmation()
  })

  it('shows the first one again when they go back to it after sending another', async () => {
    await send()
    fireEvent.click(screen.getByRole('button', { name: 'booking.confirmation.bookAnother' }))
    fireEvent.click((await screen.findAllByTestId('public-booking-service-card'))[1])
    await pickTime('2026-12-28', '09:30')
    fillForm()
    server.onBook = () => saved('booking-2')
    submit()
    expect((await confirmation()).textContent).toMatch(/Resina.*09:30/)

    act(() => window.history.go(-3))
    await waitFor(() => expect(address()).toBe('/book/clinica-demo/confirmation?id=booking-1'))
    expect((await confirmation()).textContent).toMatch(/Limpieza.*09:00/)

    act(() => window.history.go(3))
    await waitFor(() => expect(address()).toBe('/book/clinica-demo/confirmation?id=booking-2'))
    expect((await confirmation()).textContent).toMatch(/Resina.*09:30/)
  })

  it('asks for another appointment from the top of the page', async () => {
    await send()
    vi.mocked(window.scrollTo).mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'booking.confirmation.bookAnother' }))
    await screen.findAllByTestId('public-booking-service-card')

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
    expect(document.activeElement?.textContent).toBe('booking.steps.selectService')
  })

  it('asks for another appointment with an empty form', async () => {
    await send()

    fireEvent.click(screen.getByRole('button', { name: 'booking.confirmation.bookAnother' }))
    fireEvent.click((await screen.findAllByTestId('public-booking-service-card'))[1])
    expect(address()).toBe('/book/clinica-demo')
    await pickTime()
    expect(field('name').value).toBe('')
    fillForm()
    submit()
    await waitFor(() => expect(server.sent).toHaveLength(2))
    expect(server.sent[1].request_id).not.toBe(server.sent[0].request_id)
  })
})

describe('going back', () => {
  const back = () => fireEvent.click(screen.getByRole('button', { name: 'booking.actions.back' }))

  it('keeps the day, the time and what was written', async () => {
    await openCalendar()
    await pickTime()
    fillForm()

    back()
    await waitFor(() => expect(day('2026-12-28').getAttribute('aria-pressed')).toBe('true'))
    await waitFor(() => expect(times()).toContain('09:00'))
    expect(timeButton('09:00').getAttribute('aria-pressed')).toBe('true')

    back()
    const cards = await screen.findAllByTestId('public-booking-service-card')
    expect(cards.map((card) => card.getAttribute('aria-pressed'))).toEqual(['true', 'false'])

    fireEvent.click(cards[0])
    await screen.findAllByTestId('public-booking-date')
    await pickTime()
    expect(field('name').value).toBe('Ana Prueba')
  })

  it('works with the button of the phone', async () => {
    await openCalendar()
    await pickTime()
    fillForm()

    act(() => window.history.back())
    await screen.findAllByTestId('public-booking-date')
    act(() => window.history.forward())
    await waitFor(() => expect(field('name').value).toBe('Ana Prueba'))
  })

  it('forgets the time when the service changes, because it may not fit', async () => {
    await openCalendar()
    await pickTime()
    back()
    await screen.findAllByTestId('public-booking-date')
    back()
    fireEvent.click((await screen.findAllByTestId('public-booking-service-card'))[1])
    await screen.findAllByTestId('public-booking-date')
    expect(day('2026-12-28').getAttribute('aria-pressed')).toBe('false')
    expect(times()).toEqual([])
  })
})
