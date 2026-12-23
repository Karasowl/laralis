import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.fn(async () => undefined)
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }))

vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/patients/use-clinic-id', () => ({
  useClinicId: () => 'clinic-1',
  withClinic: (path: string, clinicId: string) => `${path}?clinicId=${clinicId}`,
}))
vi.mock('./use-api', () => ({ useApi: () => ({ data: null, loading: false, get: vi.fn() }) }))
vi.mock('./use-swr-crud', () => ({
  useSwrCrud: () => ({ items: [], response: undefined, loading: false, isValidating: false, refresh }),
}))

import { useTreatments } from './use-treatments'

const fetchMock = vi.fn()
const answers = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))
function saving<T>(change: (treatments: ReturnType<typeof useTreatments>) => Promise<T>) {
  const { result } = renderHook(() => useTreatments({ autoLoad: false }))
  return act(() => change(result.current))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('saving a treatment', () => {
  it('sends the balance on screen with each payment', async () => {
    answers(200, { data: {} })

    await saving((treatments) => treatments.registerPayment('t1', 25000, 60000))

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/treatments/t1/payment?clinicId=clinic-1')
    expect(JSON.parse(options.body)).toEqual({
      clinic_id: 'clinic-1',
      amount_cents: 25000,
      expected_balance_cents: 60000,
    })
  })

  it('brings the list again when the connection is lost, because it may have been saved', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await saving((treatments) => treatments.registerPayment('t1', 25000, 60000))

    expect(result).toEqual({ ok: false })
    expect(refresh).toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('connectionLost'))
  })

  it('takes as deleted what is not there anymore', async () => {
    answers(404, { error: 'Treatment not found' })

    const result = await saving((treatments) => treatments.deleteTreatment('t1'))

    expect(result).toEqual({ ok: true })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does not hide that a treatment to edit is gone', async () => {
    answers(404, { error: 'Treatment not found' })

    const result = await saving((treatments) => treatments.updateTreatment('t1', { notes: 'x' }))

    expect(result).toEqual({ ok: false })
    expect(toast.error).toHaveBeenCalled()
  })
})
