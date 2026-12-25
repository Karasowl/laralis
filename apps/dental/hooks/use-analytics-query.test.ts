import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAnalyticsQuery } from './use-analytics-query'

const mocks = vi.hoisted(() => ({ toast: vi.fn(), fetch: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('useAnalyticsQuery', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.fetch.mockReset()
    vi.stubGlobal('fetch', mocks.fetch)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('ignores the answer of dates that are no longer selected', async () => {
    const pending: Record<string, (response: Response) => void> = {}
    mocks.fetch.mockImplementation((url: string) => new Promise(resolve => { pending[url] = resolve }))
    const { result, rerender } = renderHook(({ url }) => useAnalyticsQuery<{ income: number }>(url), {
      initialProps: { url: '/api/may' },
    })
    rerender({ url: '/api/june' })

    await act(async () => { pending['/api/june'](json({ income: 10 })) })
    await act(async () => { pending['/api/may'](json({ income: 7775000 })) })

    expect(result.current.data).toEqual({ income: 10 })
    expect(result.current.loading).toBe(false)
  })

  it('refreshes without a loading state and keeps the numbers when the refresh fails', async () => {
    vi.useFakeTimers()
    mocks.fetch.mockResolvedValueOnce(json({ income: 1 }))
    const { result } = renderHook(() => useAnalyticsQuery<{ income: number }>('/api/month'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.data).toEqual({ income: 1 })

    mocks.fetch.mockResolvedValueOnce(json({ income: 2 }))
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
    expect(result.current).toMatchObject({ data: { income: 2 }, loading: false })

    mocks.fetch.mockResolvedValueOnce(json({ error: 'boom' }, 500))
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
    expect(result.current).toMatchObject({ data: { income: 2 }, error: null })
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('does not refresh while the person is still waiting for the first answer', async () => {
    vi.useFakeTimers()
    let answer: (response: Response) => void = () => {}
    mocks.fetch.mockImplementationOnce(() => new Promise(resolve => { answer = resolve }))
    const { result } = renderHook(() => useAnalyticsQuery<{ income: number }>('/api/month'))
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000) })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)

    await act(async () => { answer(json({ income: 1 })) })
    expect(result.current).toMatchObject({ data: { income: 1 }, loading: false })
  })

  it('reports the error of a request that the person is waiting for', async () => {
    mocks.fetch.mockResolvedValue(json({ error: 'Forbidden' }, 403))
    const { result } = renderHook(() => useAnalyticsQuery('/api/month'))
    await waitFor(() => expect(result.current.error).toBe('Forbidden'))

    expect(result.current.data).toBeNull()
    expect(mocks.toast).toHaveBeenCalledTimes(1)
  })

  it('does not ask without an endpoint', () => {
    renderHook(() => useAnalyticsQuery(null))
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
})
