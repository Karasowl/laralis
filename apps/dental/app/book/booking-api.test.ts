import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeBookingError, fetchClinic, fetchTimes, sendBooking, type BookingRequest } from './booking-api'

const request: BookingRequest = {
  attempt: 1,
  clinic_id: 'clinic-1',
  service_id: 'service-1',
  patient_name: 'Ana Prueba',
  patient_email: null,
  patient_phone: '5500000001',
  patient_notes: null,
  requested_date: '2026-12-28',
  requested_time: '09:00',
}

const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))

const noConnection = () =>
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

afterEach(() => vi.unstubAllGlobals())

describe('describeBookingError', () => {
  it('has its own words for each problem with the time, and asks for another one', () => {
    const codes = ['slot_taken', 'past', 'too_soon', 'too_far', 'closed', 'invalid']
    const errors = codes.map((code) => describeBookingError({ status: code === 'slot_taken' ? 409 : 400, code, error: 'raw english' }))

    expect(new Set(errors.map((error) => error.message)).size).toBe(codes.length)
    expect(errors.every((error) => error.needsAnotherTime)).toBe(true)
  })

  it('never shows what the server wrote', () => {
    const texts = [
      { status: 400, error: 'Validation failed' },
      { status: 400, error: 'x', code: 'something_new' },
      { status: 403, error: 'Online booking is not enabled for this clinic' },
      { status: 404, error: 'Service not found' },
      { status: 500 },
      { status: 0 },
    ].map((problem) => describeBookingError(problem).message)

    expect(texts).toEqual([
      'booking.errors.checkDetails',
      'booking.errors.checkDetails',
      'booking.errors.bookingDisabledDesc',
      'booking.errors.serviceUnavailable',
      'booking.errors.sendFailed',
      'booking.errors.offline',
    ])
  })

  it('does not say that the clinic closed its bookings when the firewall stops the request', () => {
    expect(describeBookingError({ status: 403 }).message).toBe('booking.errors.sendFailed')
    expect(describeBookingError({ status: 403, error: { code: '403', message: 'Forbidden' } }).message).toBe('booking.errors.sendFailed')
  })
})

describe('sendBooking', () => {
  it('returns the id of the request', async () => {
    answer(201, { data: { id: 'booking-1' } })
    expect(await sendBooking(request)).toEqual({ id: 'booking-1' })
  })

  it('explains a refusal, also when the answer is not JSON', async () => {
    answer(409, { error: 'This time slot is no longer available', code: 'slot_taken' })
    expect(await sendBooking(request)).toEqual({ error: { message: 'booking.errors.slotTaken', needsAnotherTime: true } })

    answer(502, '<html>Bad gateway</html>')
    expect(await sendBooking(request)).toEqual({ error: { message: 'booking.errors.sendFailed' } })
  })

  it('tells apart having no connection', async () => {
    noConnection()
    expect(await sendBooking(request)).toEqual({ error: { message: 'booking.errors.offline' } })
  })
})

describe('fetchTimes', () => {
  const query = { clinicId: 'clinic-1', serviceId: 'service-1', date: '2026-12-28' }

  it('keeps only the times that are free', async () => {
    answer(200, { data: { slots: [{ time: '09:00', available: false }, { time: '09:30', available: true }] } })
    expect(await fetchTimes(query)).toEqual(['09:30'])
  })

  it('has no times for a day the clinic does not take, which is not a failure', async () => {
    answer(400, { error: 'Cannot book appointments in the past', code: 'past' })
    expect(await fetchTimes(query)).toEqual([])
  })

  it('does not pass a failure off as a full day', async () => {
    answer(500, { error: 'Internal server error' })
    expect(await fetchTimes(query)).toBeNull()

    noConnection()
    expect(await fetchTimes(query)).toBeNull()
  })
})

describe('fetchClinic', () => {
  it('tells apart why there is nothing to book', async () => {
    const problems: unknown[] = []
    for (const status of [404, 403, 500]) {
      answer(status, { error: 'raw english' })
      problems.push(await fetchClinic('clinica-demo'))
    }
    noConnection()
    problems.push(await fetchClinic('clinica-demo'))

    expect(problems).toEqual([{ problem: 'not_found' }, { problem: 'disabled' }, { problem: 'failed' }, { problem: 'failed' }])
  })

  it('returns the clinic, with a length for the services that have none', async () => {
    answer(200, { data: { id: 'clinic-1', services: [{ id: 'service-1', duration_minutes: 45 }, { id: 'service-2' }] } })
    expect(await fetchClinic('clinica-demo')).toEqual({
      clinic: { id: 'clinic-1', services: [{ id: 'service-1', duration_minutes: 45 }, { id: 'service-2', duration_minutes: 30 }] },
    })
  })
})

describe('a connection that hangs', () => {
  /** Until the browser is told to drop it, which also keeps it from arriving later */
  const hang = (init?: RequestInit) => new Promise<never>((_, reject) => {
    init!.signal!.addEventListener('abort', () => reject(new DOMException('dropped', 'AbortError')))
  })

  it.each([
    ['before answering', (_url: string, init?: RequestInit) => hang(init)],
    ['halfway through the answer', async (_url: string, init?: RequestInit) => ({ status: 201, json: () => hang(init) })],
  ])('is dropped when it stops %s, so the person can try again', async (_name, fetch) => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(fetch))

    const answers = Promise.all([
      sendBooking(request),
      fetchClinic('clinica-demo'),
      fetchTimes({ clinicId: 'clinic-1', serviceId: 'service-1', date: '2026-12-28' }),
    ])
    await vi.advanceTimersByTimeAsync(30_000)

    expect(await answers).toEqual([{ error: { message: 'booking.errors.offline' } }, { problem: 'failed' }, null])
    vi.useRealTimers()
  })
})
