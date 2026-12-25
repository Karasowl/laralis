import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const t = (key: string, values?: { entity?: string }) => (values?.entity ? `${key}(${values.entity})` : key)
  const notices = { error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { t, notices, inner }
})
vi.mock('next-intl', () => ({ useTranslations: () => mocks.t }))
vi.mock('sonner', () => ({ toast: mocks.notices }))

import { useWorkspace } from '@/contexts/workspace-context'
import { SESSION_URL } from '@/lib/api/browser'
import { AppProviders, CLINICS, FakeApi, forgetAll, sessionFor } from '@/lib/api/fake-api.test-helper'
import { useCrudOperations } from './use-crud-operations'
import { useSwrCrud } from './use-swr-crud'

type Row = { id: string; name: string }
const PATIENTS = '/api/patients'
const wrapper = AppProviders
let api: FakeApi
let rows: Record<string, Row[]>

const config = { endpoint: PATIENTS, entityName: 'Patient', includeClinicId: true, searchParam: 'search' }
const names = (items: Row[]) => items.map((item) => item.name)

beforeEach(() => {
  document.cookie = 'clinicId=north; path=/'
  rows = { north: [{ id: '1', name: 'Ana' }], south: [{ id: '9', name: 'Zoe' }] }
  api = new FakeApi()
    .on(SESSION_URL, ({ clinicId }) => ({ body: sessionFor(clinicId) }))
    .on('/api/clinics', { body: {} })
    .on(PATIENTS, ({ url, clinicId }) => {
      const search = url.searchParams.get('search') ?? ''
      return { body: { data: rows[clinicId ?? 'north'].filter((row) => row.name.toLowerCase().includes(search)) } }
    })
    .on(`POST ${PATIENTS}`, ({ body }) => {
      rows[body.clinic_id].push({ id: String(rows[body.clinic_id].length + 1), name: body.name })
      return { status: 201, body: {} }
    })
    .on(`DELETE ${PATIENTS}/1`, () => {
      rows.north = rows.north.filter((row) => row.id !== '1')
      return { body: { success: true } }
    })
  mocks.inner.fetch = api.fetch as typeof fetch
  Object.values(mocks.notices).forEach((notice) => notice.mockReset())
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  forgetAll()
})

describe('useSwrCrud', () => {
  it('shows a new row as soon as it is saved, and says it in the language of the app', async () => {
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(names(result.current.items)).toEqual(['Ana']))

    await act(async () => {
      expect(await result.current.handleCreate({ name: 'Luis' })).toBe(true)
    })

    expect(names(result.current.items)).toEqual(['Ana', 'Luis'])
    expect(mocks.notices.success).toHaveBeenCalledWith('common.createSuccess(entities.patient)')
    expect(result.current.isSubmitting).toBe(false)
  })

  it('gives the form back with a slow connection, without waiting for the whole list', async () => {
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(names(result.current.items)).toEqual(['Ana']))

    let arrive = () => {}
    api.on(PATIENTS, () => new Promise((resolve) => { arrive = () => resolve({ body: { data: rows.north } }) }))
    await act(async () => {
      expect(await result.current.handleCreate({ name: 'Luis' })).toBe(true)
    })
    expect(result.current.isSubmitting).toBe(false)
    expect(names(result.current.items)).toEqual(['Ana'])

    await act(async () => arrive())
    await waitFor(() => expect(names(result.current.items)).toEqual(['Ana', 'Luis']))
  })

  it('removes the row and closes the question after deleting', async () => {
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => result.current.handleDeleteClick(result.current.items[0]))
    expect(result.current.deleteConfirmOpen).toBe(true)
    await act(async () => result.current.handleDeleteConfirm())

    expect(result.current).toMatchObject({ items: [], deleteConfirmOpen: false, deletingItem: null, loading: false })
  })

  it('says why something was not saved and keeps the form', async () => {
    api.on(`POST ${PATIENTS}`, { status: 409, body: { error: 'DUPLICATE_PATIENT_EMAIL' } })
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    await act(async () => {
      expect(await result.current.handleCreate({ name: 'Ana' })).toBe(false)
    })
    expect(mocks.notices.error).toHaveBeenCalledWith(
      'common.createError(entities.patient)',
      expect.objectContaining({ description: 'patients.errors.duplicate_email_detail' })
    )
    expect(mocks.notices.success).not.toHaveBeenCalled()
  })

  it('sends one request for the word that was typed and keeps the list meanwhile', async () => {
    rows.north.push({ id: '2', name: 'Luis' })
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.items).toHaveLength(2))
    const before = api.count(PATIENTS)

    for (const typed of ['l', 'lu', 'lui']) {
      await act(async () => result.current.setSearchTerm(typed))
    }
    expect(names(result.current.items)).toEqual(['Ana', 'Luis'])

    await waitFor(() => expect(names(result.current.items)).toEqual(['Luis']))
    expect(api.count(PATIENTS) - before).toBe(1)
  })

  it('takes the list of the other clinic off the screen at once', async () => {
    const seen: string[] = []
    const { result } = renderHook(
      () => {
        const crud = useSwrCrud<Row>(config)
        const { currentClinic, setCurrentClinic } = useWorkspace()
        seen.push(`${currentClinic?.id}:${names(crud.items)}`)
        return { ...crud, setCurrentClinic }
      },
      { wrapper }
    )
    await waitFor(() => expect(names(result.current.items)).toEqual(['Ana']))

    await act(async () => result.current.setCurrentClinic(CLINICS[1]))
    await waitFor(() => expect(names(result.current.items)).toEqual(['Zoe']))
    expect(seen).not.toContain('south:Ana')
    expect(seen).not.toContain('north:Zoe')
  })

  it('ends loading without an answer when the list cannot be loaded, and says it', async () => {
    api.on(PATIENTS, { status: 503, body: {} })
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current).toMatchObject({ items: [], response: undefined, error: 'connection.server' })
    expect(mocks.notices.error).toHaveBeenCalledWith('connection.loadFailed', expect.anything())
  })

  it('leaves the previous list on screen when the next one fails, and says that it failed', async () => {
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    api.on(PATIENTS, { status: 500, body: {} })
    await act(async () => result.current.setSearchTerm('luis'))
    await waitFor(() => expect(result.current.error).toBe('connection.server'))
    expect(result.current).toMatchObject({ loading: false, items: rows.north })
  })

  it('gives the form back when the list cannot be refreshed after saving', async () => {
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    api.on(PATIENTS, new TypeError('Failed to fetch'))
    await act(async () => {
      expect(await result.current.handleCreate({ name: 'Luis' })).toBe(true)
    })
    online.mockRestore()
  })

  it('starts with the list of its own clinic when the cookie is the one of another tab', async () => {
    sessionStorage.setItem('selectedClinicId', 'south')
    const { result } = renderHook(() => useSwrCrud<Row>(config), { wrapper })
    await waitFor(() => expect(names(result.current.items)).toEqual(['Zoe']))

    const asked = api.requests.filter((request) => request.startsWith(`${PATIENTS}?`))
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.filter((request) => !request.includes('clinic_id=south'))).toEqual([])
  })
})

describe('useCrudOperations', () => {
  it('is the same list, and says why it is empty', async () => {
    api.on(PATIENTS, { status: 403, body: { error: 'Forbidden' } })
    const { result } = renderHook(() => useCrudOperations<Row>({ ...config, entityName: 'paciente' }), { wrapper })
    await waitFor(() =>
      expect(mocks.notices.error).toHaveBeenCalledWith(
        'common.loadError(paciente)',
        expect.objectContaining({ description: 'connection.forbidden' })
      )
    )
    expect(result.current).toMatchObject({ items: [], loading: false })

    api.on(PATIENTS, { body: { data: rows.north } })
    await act(async () => result.current.fetchItems())
    expect(names(result.current.items)).toEqual(['Ana'])
  })
})
