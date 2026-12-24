import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const t = (key: string) => key
  const notices = { error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }
  const inner: { fetch: typeof fetch } = { fetch: globalThis.fetch }
  // The provider wraps fetch when it loads, so the one that each test decides goes underneath.
  globalThis.fetch = (...args) => inner.fetch(...args)
  return { t, notices, inner }
})
vi.mock('next-intl', () => ({ useTranslations: () => mocks.t }))
vi.mock('sonner', () => ({ toast: mocks.notices }))

import { SwrProvider } from '@/components/providers/swr-provider'
import { FakeApi } from '@/lib/api/fake-api.test-helper'
import { useApi, useParallelApi } from './use-api'

let api: FakeApi
let address = 0
const newPath = () => `/api/test-${++address}`
const wrapper = SwrProvider

beforeEach(() => {
  api = new FakeApi()
  mocks.inner.fetch = api.fetch as typeof fetch
  Object.values(mocks.notices).forEach((notice) => notice.mockReset())
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useApi', () => {
  it('asks once for what several components show', async () => {
    const path = newPath()
    api.on(path, { body: { data: ['Ana'] } })

    const { result } = renderHook(() => [useApi(path, { autoFetch: true }), useApi(path, { autoFetch: true })], { wrapper })
    expect(result.current.map((part) => part.loading)).toEqual([true, true])

    await waitFor(() => expect(result.current[1].data).toEqual({ data: ['Ana'] }))
    expect(result.current[0].loading).toBe(false)
    expect(api.count(path)).toBe(1)
  })

  it('shows at once what was there when coming back, and checks it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const path = newPath()
    api.on(path, { body: ['Ana'] })
    const first = renderHook(() => useApi(path, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(first.result.current.data).toEqual(['Ana']))
    first.unmount()

    // Meanwhile somebody adds a row from another computer.
    api.on(path, { body: ['Ana', 'Luis'] })
    await vi.advanceTimersByTimeAsync(15_000)
    const seen: unknown[] = []
    const again = renderHook(
      () => {
        const { data, loading } = useApi(path, { autoFetch: true })
        seen.push([data, loading])
        return data
      },
      { wrapper }
    )
    expect(seen[0]).toEqual([['Ana'], false])
    await waitFor(() => expect(again.result.current).toEqual(['Ana', 'Luis']))
  })

  it('waits for get() without autoFetch', async () => {
    const path = newPath()
    api.on(path, () => new Promise((resolve) => setTimeout(() => resolve({ body: ['Ana'] }), 20)))
    const { result } = renderHook(() => useApi(path), { wrapper })
    expect(result.current).toMatchObject({ data: null, loading: false })
    expect(api.count(path)).toBe(0)

    const answer = vi.fn()
    await act(async () => void result.current.get().then(answer))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.data).toEqual(['Ana']))
    expect(answer).toHaveBeenCalledWith({ success: true, data: ['Ana'] })
    expect(api.count(path)).toBe(1)
  })

  it('starts when autoFetch is allowed later', async () => {
    const path = newPath()
    api.on(path, { body: ['Ana'] })
    const { result, rerender } = renderHook(({ allowed }) => useApi(path, { autoFetch: allowed }), {
      wrapper,
      initialProps: { allowed: false },
    })
    rerender({ allowed: true })
    await waitFor(() => expect(result.current.data).toEqual(['Ana']))
  })

  it('shows a change made from anywhere, and never an old answer afterwards', async () => {
    const list = newPath()
    const other = newPath()
    const rows = ['Ana']
    api.on(list, () => ({ body: [...rows] })).on(other, () => ({ body: [...rows] }))
    api.on(`POST ${list}`, ({ body }) => {
      rows.push(body.name)
      return { status: 201, body: {} }
    })
    const visited = renderHook(() => useApi(other, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(visited.result.current.data).toEqual(['Ana']))
    visited.unmount()
    const { result } = renderHook(() => useApi(list, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(['Ana']))

    await act(async () => {
      await fetch(list, { method: 'POST', body: JSON.stringify({ name: 'Luis' }) })
    })

    await waitFor(() => expect(result.current.data).toEqual(['Ana', 'Luis']))
    const back = renderHook(() => useApi(other, { autoFetch: true }), { wrapper })
    expect(back.result.current).toMatchObject({ data: null, loading: true })
    await waitFor(() => expect(back.result.current.data).toEqual(['Ana', 'Luis']))
  })

  it('keeps quiet when checking what is on screen fails, unless a change made it old', async () => {
    const path = newPath()
    api.on(path, { body: ['Ana'] })
    const { result } = renderHook(() => useApi(path, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(['Ana']))

    vi.useFakeTimers()
    api.on(path, { status: 500, body: {} }).on('POST /api/patients', { status: 201, body: {} })
    await act(async () => {
      void result.current.refetch()
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(mocks.notices.error).not.toHaveBeenCalled()

    await act(async () => {
      await fetch('/api/patients', { method: 'POST' })
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(result.current.data).toEqual(['Ana'])
    expect(mocks.notices.error).toHaveBeenCalledWith('connection.loadFailed', expect.objectContaining({ id: 'load-failed' }))
  })

  it('leaves the error to a component that shows its own, unless it still shows something old', async () => {
    const path = newPath()
    vi.useFakeTimers()
    api.on(path, { status: 500, body: {} }).on('POST /api/patients', { status: 201, body: {} })
    const { result } = renderHook(() => useApi(path, { autoFetch: true, showsOwnError: true }), { wrapper })
    await act(() => vi.advanceTimersByTimeAsync(4000))
    expect(result.current).toMatchObject({ data: null, error: 'connection.server' })
    expect(mocks.notices.error).not.toHaveBeenCalled()

    api.on(path, { body: ['Ana'] })
    await act(async () => {
      void result.current.refetch()
      await vi.advanceTimersByTimeAsync(4000)
    })
    expect(result.current.data).toEqual(['Ana'])

    api.on(path, { status: 500, body: {} })
    await act(async () => {
      await fetch('/api/patients', { method: 'POST' })
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(result.current.data).toEqual(['Ana'])
    expect(mocks.notices.error).toHaveBeenCalledWith('connection.loadFailed', expect.objectContaining({ id: 'load-failed' }))
  })

  it('says why there is nothing to show', async () => {
    const path = newPath()
    api.on(path, { status: 403, body: { error: 'Forbidden' } })
    const { result } = renderHook(() => useApi(path, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(result.current.error).toBe('connection.forbidden'))
    expect(result.current).toMatchObject({ data: null, loading: false })
    expect(mocks.notices.error).not.toHaveBeenCalled()
  })

  it('sends a change without touching what was loaded, and says when it fails', async () => {
    const path = newPath()
    api.on(path, { body: ['Ana'] }).on(`POST ${path}`, { status: 201, body: { id: '1' } })
    const { result } = renderHook(() => useApi(path, { autoFetch: true }), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(['Ana']))

    await act(async () => {
      expect(await result.current.post({ name: 'Luis' })).toEqual({ success: true, data: { id: '1' } })
    })
    expect(result.current.data).toEqual(['Ana'])

    api.on(`POST ${path}`, { status: 400, body: { error: 'Invalid payload', message: 'Falta el nombre' } })
    await act(async () => {
      expect(await result.current.post({})).toEqual({ success: false, error: 'Falta el nombre' })
    })
    expect(mocks.notices.error).toHaveBeenCalledWith('common.error', { description: 'Falta el nombre' })
  })
})

describe('useParallelApi', () => {
  const load = (fetchAll: ReturnType<typeof useParallelApi>['fetchAll'], ...paths: string[]) =>
    fetchAll(paths.map((endpoint) => ({ endpoint })))

  it('delivers the parts together, and nothing for the ones without permission', async () => {
    const [allowed, denied] = [newPath(), newPath()]
    api.on(allowed, { body: { total: 5 } }).on(denied, { status: 403, body: { error: 'Forbidden' } })
    const { result } = renderHook(() => useParallelApi(), { wrapper })

    await act(async () => {
      expect(await load(result.current.fetchAll, allowed, denied)).toEqual([{ total: 5 }, {}])
    })
    expect(result.current.loading).toBe(false)
  })

  it('says that a part could not be loaded, and delivers the others', async () => {
    vi.useFakeTimers()
    const [works, broken] = [newPath(), newPath()]
    api.on(works, { body: { total: 5 } }).on(broken, { status: 500, body: { error: 'Internal server error' } })
    const { result } = renderHook(() => useParallelApi(), { wrapper })

    const delivered = vi.fn()
    await act(async () => {
      void load(result.current.fetchAll, works, broken).then(delivered)
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(delivered).toHaveBeenCalledWith([{ total: 5 }, {}])
    expect(mocks.notices.error).toHaveBeenCalledWith('connection.loadFailed', expect.anything())
  })

  it('keeps quiet when a refresh fails, because what is on screen is still true', async () => {
    vi.useFakeTimers()
    const path = newPath()
    api.on(path, { body: { total: 5 } })
    const { result } = renderHook(() => useParallelApi(), { wrapper })
    await act(async () => void (await load(result.current.fetchAll, path)))

    // The dashboard loads its numbers again every five minutes.
    await vi.advanceTimersByTimeAsync(300_000)
    api.on(path, new TypeError('Failed to fetch'))
    const delivered = vi.fn()
    await act(async () => {
      void load(result.current.fetchAll, path).then(delivered)
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(api.count(path)).toBe(2)
    expect(delivered).toHaveBeenCalledWith([{ total: 5 }])
    expect(mocks.notices.error).not.toHaveBeenCalled()
  })

  it('answers two loads at the same time, each one with its own', async () => {
    const [page, chart] = [newPath(), newPath()]
    let finishPage = () => {}
    api.on(page, () => new Promise((resolve) => (finishPage = () => resolve({ body: 'page' }))))
    api.on(chart, { body: 'chart' })
    const { result } = renderHook(() => useParallelApi(), { wrapper })

    const shown: unknown[] = []
    await act(async () => {
      void load(result.current.fetchAll, page).then((values) => shown.push(...values))
      void load(result.current.fetchAll, chart).then((values) => shown.push(...values))
      await new Promise((resolve) => setTimeout(resolve, 5))
      finishPage()
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    expect(shown).toEqual(['chart', 'page'])
  })

  it('delivers at once what it knows and loads again only when it changed', async () => {
    const path = newPath()
    api.on(path, { body: { total: 5 } })
    const first = renderHook(() => useParallelApi(), { wrapper })
    await act(async () => void (await load(first.result.current.fetchAll, path)))
    first.unmount()

    const { result } = renderHook(() => useParallelApi(), { wrapper })
    const before = result.current.fetchAll
    await act(async () => {
      expect(await load(before, path)).toEqual([{ total: 5 }])
    })
    expect(api.count(path)).toBe(1)

    // Somebody saves a payment in another part of the screen.
    api.on(path, { body: { total: 9 } }).on('POST /api/payments', { body: {} })
    await act(async () => void (await fetch('/api/payments', { method: 'POST' })))
    await waitFor(() => expect(result.current.fetchAll).not.toBe(before))
    await act(async () => {
      expect(await load(result.current.fetchAll, path)).toEqual([{ total: 9 }])
    })
    expect(api.count(path)).toBe(2)
  })
})
