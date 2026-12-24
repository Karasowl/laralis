import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ZPatientForm } from '@/lib/zod'

const refresh = vi.fn(async () => undefined)
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/patients/use-clinic-id', () => ({
  useClinicId: () => 'clinic-1',
  withClinic: (path: string, clinicId: string) => `${path}?clinicId=${clinicId}`,
}))
vi.mock('./use-swr-crud', () => ({
  useSwrCrud: () => ({ items: [], response: undefined, loading: false, isValidating: false, refresh }),
}))

import { usePatients } from './use-patients'

const fetchMock = vi.fn()

function saving<T>(change: (patients: ReturnType<typeof usePatients>) => Promise<T>) {
  const { result } = renderHook(() => usePatients())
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

describe('saving a patient', () => {
  it('clears a field in the clinic on screen', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    expect(await saving((patients) => patients.updatePatient('p1', { phone: '' }))).toEqual({ ok: true })

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/patients/p1?clinicId=clinic-1')
    expect(JSON.parse(options.body)).toEqual({ phone: '', clinic_id: 'clinic-1' })
  })

  it('names the form it comes from, so sending it again is the same patient', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    await saving((patients) => patients.createPatient({ first_name: 'Eva', last_name: 'Sol' } as ZPatientForm, 'form-1'))

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ first_name: 'Eva', request_id: 'form-1' })
  })

  it('brings the list again when the connection is lost, because it may have been saved', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    expect(await saving((patients) => patients.deletePatient('p1'))).toEqual({ ok: false })
    expect(refresh).toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('connectionLost'))
  })

  it('takes as deleted who is not there anymore', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"patient_not_found"}', { status: 404 }))

    expect(await saving((patients) => patients.deletePatient('p1'))).toEqual({ ok: true })
    expect(toast.error).not.toHaveBeenCalled()
  })
})
