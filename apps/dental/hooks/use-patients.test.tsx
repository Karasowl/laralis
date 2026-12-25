import { act, renderHook } from '@testing-library/react'
import useSWR, { mutate } from 'swr'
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

  it('brings what the notes say now when somebody else changed them', async () => {
    const answer = { code: 'changed_meanwhile', changed: { notes: 'Alergia' } }
    fetchMock.mockResolvedValue(new Response(JSON.stringify(answer), { status: 409 }))

    expect(await saving((patients) => patients.updatePatient('p1', { notes: 'Otra', seen: [{ notes: '' }] })))
      .toMatchObject({ ok: false, changed: { notes: 'Alergia' } })
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.changedMeanwhile')
  })

  it('gives who else has that name, and leaves it to the window that asks', async () => {
    const same_name = [{ name: 'Eva Sol', phone: '7221234567' }]
    const answer = { code: 'DUPLICATE_PATIENT_NAME', data: { name: 'Eva Sol', same_name } }
    fetchMock.mockResolvedValue(new Response(JSON.stringify(answer), { status: 409 }))
    const eva = { first_name: 'Eva', last_name: 'Sol' } as ZPatientForm

    expect(await saving((patients) => patients.createPatient(eva, 'form-1'))).toMatchObject({ ok: false, sameName: same_name })
    expect(toast.error).not.toHaveBeenCalled()

    await saving((patients) => patients.createPatient({ ...eva, allow_same_name: true }, 'form-1'))
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ allow_same_name: true, request_id: 'form-1' })
  })

  it('names the form it comes from, so sending it again is the same patient', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    await saving((patients) => patients.createPatient({ first_name: 'Eva', last_name: 'Sol' } as ZPatientForm, 'form-1'))

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ first_name: 'Eva', request_id: 'form-1' })
  })

  it('is done when the server says so, and the list on screen already shows it', async () => {
    const address = '/api/patients?clinicId=clinic-1&include_activity=true'
    const listed = { id: 'p1', phone: '7225550001', campaign_id: 'c1', campaign: { name: 'Radio' }, activity: { treatments: 2 } }
    const screen = renderHook(() => useSWR(address).data).result
    await act(() => mutate(address, { data: [listed] }, { revalidate: false }))
    refresh.mockReturnValue(new Promise(() => undefined))
    const answer = (data: object) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data }), { status: 200 }))

    answer({ id: 'p1', phone: '', campaign_id: 'c2' })
    await saving((patients) => patients.updatePatient('p1', { phone: '' }))
    answer({ id: 'p2', phone: null })
    await saving((patients) => patients.createPatient({ first_name: 'Eva', last_name: 'Sol' } as ZPatientForm))

    expect(screen.current.data).toEqual([
      { id: 'p2', phone: null },
      { id: 'p1', phone: '', campaign_id: 'c2', activity: { treatments: 2 } },
    ])
    expect(refresh).toHaveBeenCalledTimes(2)
  }, 2000)

  it('brings the list again when the connection is lost, because it may have been saved', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    expect(await saving((patients) => patients.deletePatient('p1'))).toEqual({ ok: false, isLost: true })
    expect(refresh).toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('connectionLost'))
  })

  it('does not know whether it was saved when the server breaks halfway', async () => {
    const answers = (status: number) => fetchMock.mockResolvedValueOnce(new Response('{"code":"invalid_data"}', { status }))
    const change = () => saving((patients) => patients.updatePatient('p1', { phone: '' }))

    answers(500)
    expect(await change()).toMatchObject({ ok: false, isLost: true })
    answers(400)
    expect(await change()).toMatchObject({ ok: false, isLost: false })
  })

  it('takes as deleted who is not there anymore', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"patient_not_found"}', { status: 404 }))

    expect(await saving((patients) => patients.deletePatient('p1'))).toEqual({ ok: true })
    expect(toast.error).not.toHaveBeenCalled()
  })
})
