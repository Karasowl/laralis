import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyPrescriptionForm } from '@/app/prescriptions/prescription-form-values'
import { usePrescriptions } from './use-prescriptions'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 'notice-1') } }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'clinic-1' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'clinic-1' } }) }))

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

/** Answers of the server by method and path. The list is the one that changes in each test */
let server: (method: string, url: URL, body: any) => Response | Promise<Response>
const requests: Array<{ method: string; url: URL; body: any }> = []

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  requests.length = 0
  server = () => reply(200, { data: [{ id: 'rx-1' }] })
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const request = {
      method: init?.method ?? 'GET',
      url: new URL(input, 'http://localhost'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }
    requests.push(request)
    return server(request.method, request.url, request.body)
  }))
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>
)

type Options = Parameters<typeof usePrescriptions>[0]
const open = (initialProps: Options = {}) => renderHook((options: Options) => usePrescriptions(options), { wrapper, initialProps })
const listRequests = () => requests.filter(({ method, url }) => method === 'GET' && url.pathname === '/api/prescriptions')

describe('the list', () => {
  it('asks the server for what is filtered', async () => {
    const { result, rerender } = open()
    await waitFor(() => expect(result.current.prescriptions).toHaveLength(1))

    rerender({ status: 'cancelled', patientId: 'p1', startDate: '2026-12-01', endDate: '2026-12-31' })
    await waitFor(() => expect(listRequests()).toHaveLength(2))

    const { searchParams } = listRequests()[1].url
    expect(searchParams.get('status')).toBe('cancelled')
    expect(searchParams.get('patientId')).toBe('p1')
    expect(searchParams.get('startDate')).toBe('2026-12-01')
    expect(searchParams.get('endDate')).toBe('2026-12-31')
    expect(searchParams.get('clinicId')).toBe('clinic-1')
  })

  it('does not ask again when nothing in the filters changed', async () => {
    const { result, rerender } = open({ status: 'active' })
    await waitFor(() => expect(result.current.prescriptions).toHaveLength(1))
    rerender({ status: 'active' })
    rerender({ status: 'active' })

    expect(listRequests()).toHaveLength(1)
  })

  it('says it when the list could not be read', async () => {
    server = (_method, url) => (url.pathname === '/api/prescriptions' ? reply(500, { error: 'boom' }) : reply(200, { data: [] }))
    const { result } = open()

    expect(result.current.loadFailed).toBe(false)
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
  })

  it('does not pass off the previous list as the one of a filter that failed', async () => {
    server = (_method, url) => (url.searchParams.get('patientId') === 'p2' ? reply(500, {}) : reply(200, { data: [{ id: 'rx-1' }] }))
    const { result, rerender } = open({ patientId: 'p1' })
    await waitFor(() => expect(result.current.prescriptions).toHaveLength(1))
    expect(result.current.loadFailed).toBe(false)

    rerender({ patientId: 'p2' })
    await waitFor(() => expect(result.current.loadFailed).toBe(true))

    rerender({ patientId: 'p1' })
    await waitFor(() => expect(result.current.isRefreshing).toBe(false))
    expect(result.current.loadFailed).toBe(false)
  })

  it('brings only the patients for the form', async () => {
    server = (_method, url) => reply(200, { data: url.pathname === '/api/patients' ? [{ id: 'p1', first_name: 'Ana' }] : [] })
    const { result } = open()

    await waitFor(() => expect(result.current.patients).toHaveLength(1))
    expect(requests.map(({ url }) => url.pathname).sort()).toEqual(['/api/patients', '/api/prescriptions'])
  })

  it('keeps the patients that were there when they cannot be read again, and says it', async () => {
    server = () => reply(200, { data: [{ id: 'p1', first_name: 'Ana' }] })
    const { result } = open()
    await waitFor(() => expect(result.current.patients).toHaveLength(1))

    server = () => reply(500, {})
    await act(async () => { await result.current.loadPatients() })
    expect(result.current.patients).toHaveLength(1)
    expect(result.current.patientsFailed).toBe(true)
  })
})

describe('saving', () => {
  const prescription = { ...emptyPrescriptionForm('2026-12-23'), patient_id: 'p1' }
  const answerWrites = (response: () => Response | Promise<Response>) => {
    server = (method) => (method === 'GET' ? reply(200, { data: [] }) : response())
  }

  it('does not make the person wait for the list, and says that it is being read', async () => {
    const { result } = open()
    await waitFor(() => expect(result.current.prescriptions).toHaveLength(1))
    expect(result.current.isRefreshing).toBe(false)

    let sendList = (_response: Response) => {}
    server = (method) => (method === 'POST' ? reply(201, { data: {} }) : new Promise((resolve) => { sendList = resolve }))
    await act(async () => expect(await result.current.createPrescription(prescription)).toBe(true))
    await waitFor(() => expect(result.current.isRefreshing).toBe(true))

    await act(async () => sendList(reply(200, { data: [{ id: 'rx-1' }, { id: 'rx-2' }] })))
    await waitFor(() => expect(result.current.prescriptions).toHaveLength(2))
    expect(result.current.isRefreshing).toBe(false)
  })
  it('says once that it was saved, names the clinic on screen and reads the list again', async () => {
    answerWrites(() => reply(201, { data: { id: 'rx-2' } }))
    const { result } = open()
    await waitFor(() => expect(listRequests()).toHaveLength(1))

    let saved
    await act(async () => { saved = await result.current.createPrescription(prescription, 'form-1') })

    expect(saved).toBe(true)
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('prescriptions.messages.created')
    expect(requests.find(({ method }) => method === 'POST')?.body).toEqual({ clinic_id: 'clinic-1', request_id: 'form-1', ...prescription })
    expect(listRequests()).toHaveLength(2)
  })

  it('says once why it was not saved, in the words of the app', async () => {
    answerWrites(() => reply(404, { error: 'patient_not_found', code: 'patient_not_found', message: 'Patient not found' }))
    const { result } = open()

    let saved
    await act(async () => { saved = await result.current.createPrescription(prescription) })

    expect(saved).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('prescriptions.errors.patient_not_found')
  })

  it('does not say it was cancelled when it was not', async () => {
    answerWrites(() => reply(500, { error: 'Internal server error' }))
    const { result } = open()

    let saved
    await act(async () => { saved = await result.current.cancelPrescription('rx-1') })

    expect(saved).toBe(false)
    const cancelled = requests.find(({ method }) => method === 'DELETE')
    expect(cancelled?.url.pathname).toBe('/api/prescriptions/rx-1')
    expect(cancelled?.url.searchParams.get('clinicId')).toBe('clinic-1')
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('prescriptions.messages.error')
  })

  it('says that it may be saved when the connection is lost, and reads the list again', async () => {
    answerWrites(() => Promise.reject(new TypeError('Failed to fetch')))
    const { result } = open()
    await waitFor(() => expect(listRequests()).toHaveLength(1))

    let saved
    await act(async () => { saved = await result.current.updatePrescription('rx-1', { notes: '' }) })

    expect(saved).toBe(false)
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.connectionLost')
    expect(listRequests()).toHaveLength(2)
  })
})

describe('the PDF', () => {
  const prescription = { id: 'rx-1', prescription_number: '2026-00012' }
  const pdfRequests = () => requests.filter(({ url }) => url.pathname.endsWith('/pdf'))

  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:1'), revokeObjectURL: vi.fn() }))
  })

  it('downloads one at a time and says when it is ready', async () => {
    let finish = (_response: Response) => {}
    server = (_method, url) => url.pathname.endsWith('/pdf')
      ? new Promise<Response>((resolve) => { finish = resolve })
      : reply(200, { data: [] })
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download) })
    const { result } = open()

    let first: Promise<void> | undefined
    act(() => { first = result.current.downloadPDF(prescription); void result.current.downloadPDF(prescription) })
    expect(pdfRequests()).toHaveLength(1)
    expect(result.current.isDownloading).toBe(true)
    expect(toast.loading).toHaveBeenCalledWith('prescriptions.messages.pdf_preparing')

    await act(async () => {
      finish(new Response('%PDF', { headers: { 'Content-Disposition': 'attachment; filename="receta-2026-00012.pdf"' } }))
      await first
    })
    expect(names).toEqual(['receta-2026-00012.pdf'])
    expect(toast.success).toHaveBeenCalledWith('prescriptions.messages.pdf_downloaded', { id: 'notice-1' })
    expect(result.current.isDownloading).toBe(false)
  })

  it('says it when it could not be prepared, and lets the person try again', async () => {
    server = (_method, url) => (url.pathname.endsWith('/pdf') ? reply(500, { error: 'Failed to generate PDF' }) : reply(200, { data: [] }))
    const { result } = open()

    await act(() => result.current.downloadPDF(prescription))
    expect(toast.error).toHaveBeenCalledWith('prescriptions.messages.pdf_error', { id: 'notice-1' })

    await act(() => result.current.downloadPDF(prescription))
    expect(pdfRequests()).toHaveLength(2)
  })
})
