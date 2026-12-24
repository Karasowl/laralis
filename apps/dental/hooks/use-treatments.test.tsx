import { act, renderHook } from '@testing-library/react'
import useSWR, { mutate } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.fn(async () => undefined)
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }))
const answered = vi.hoisted(() => ({ byPath: {} as Record<string, unknown> }))

vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/patients/use-clinic-id', () => ({
  useClinicId: () => 'clinic-1',
  withClinic: (path: string, clinicId: string) => `${path}?clinicId=${clinicId}`,
}))
vi.mock('./use-api', () => ({
  useApi: (path: string) => {
    const data = answered.byPath[path.split('?')[0]] ?? null
    return { data, loading: false, get: async () => ({ success: true, data }) }
  },
}))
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
  answered.byPath = {}
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('what the form offers', () => {
  it('reads the patients and the services, each one in the shape its route answers with', async () => {
    answered.byPath = { '/api/patients': { data: [{ id: 'p1' }] }, '/api/services': [{ id: 's1' }] }

    const { result } = renderHook(() => useTreatments({ autoLoad: false }))

    expect(result.current.patients).toEqual([{ id: 'p1' }])
    expect(result.current.services).toEqual([{ id: 's1' }])
    expect((await result.current.loadRelatedData()).services).toEqual([{ id: 's1' }])
  })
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

  it('is done when the server says so, and the list on screen already shows it', async () => {
    const address = '/api/treatments?clinicId=clinic-1&page=0'
    const listed = { id: 't1', patient_id: 'p1', patient: { first_name: 'Eva' }, status: 'completed', minutes: 30 }
    const screen = renderHook(() => useSWR(address).data).result
    await act(() => mutate(address, { data: [listed, { id: 't2' }], pagination: { total: 2 } }, { revalidate: false }))
    refresh.mockReturnValue(new Promise(() => undefined))

    // The database says scheduled where the screens say pending
    answers(200, { data: { id: 't1', patient_id: 'p2', status: 'scheduled', duration_minutes: 45 } })
    await saving((treatments) => treatments.updateTreatment('t1', { patient_id: 'p2', minutes: 45 }))
    answers(200, { message: 'deleted' })
    await saving((treatments) => treatments.deleteTreatment('t2'))

    expect(screen.current.pagination).toEqual({ total: 2 })
    expect(screen.current.data).toHaveLength(1)
    expect(screen.current.data[0]).toMatchObject({ id: 't1', patient_id: 'p2', status: 'pending', minutes: 45 })
    expect(screen.current.data[0].patient).toBeUndefined()
    expect(refresh).toHaveBeenCalledTimes(2)
  }, 2000)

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
