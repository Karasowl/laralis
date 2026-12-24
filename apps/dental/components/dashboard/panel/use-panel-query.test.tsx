import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REFRESH_EVERY_MS, usePanelQuery } from './use-panel-query'

type Reply = { status?: number; body?: unknown }

/** Answers by hand, so each test decides which request ends first. */
let pending: Record<string, Array<(reply: Reply) => void>>

// The request hook may remember an address between tests, so each one asks for its own
let test = 0
const own = (path: string) => `/${test}${path}`

function answer(endpoint: string, reply: Reply) {
  const next = pending[own(endpoint)]?.shift()
  if (!next) throw new Error(`Nobody asked for ${endpoint}`)
  return act(async () => { next(reply) })
}

beforeEach(() => {
  test += 1
  pending = {}
  vi.stubGlobal('fetch', vi.fn((endpoint: string) => new Promise((resolve) => {
    (pending[endpoint] ??= []).push(({ status = 200, body = {} }) => resolve({
      ok: status < 400,
      status,
      statusText: 'Error',
      text: async () => JSON.stringify(body),
    }))
  })))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const render = (endpoint: string | null, options?: { keepPrevious?: boolean; autoRefresh?: boolean }) =>
  renderHook(({ url }) => usePanelQuery<{ value: number }>(url && own(url), options), { initialProps: { url: endpoint } })

describe('usePanelQuery', () => {
  it('goes from loading to the answer', async () => {
    const { result } = render('/a')
    expect(result.current).toMatchObject({ data: null, loading: true, failed: false })
    await answer('/a', { body: { value: 1 } })
    expect(result.current).toMatchObject({ data: { value: 1 }, loading: false, failed: false })
  })

  it('asks for nothing without an address', () => {
    const { result } = render(null)
    expect(fetch).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ data: null, loading: false, failed: false })
  })

  it('asks again with the numbers on screen, and says when the new ones did not arrive', async () => {
    const { result } = render('/a')
    await answer('/a', { body: { value: 1 } })

    let arrived: Promise<boolean> | undefined
    act(() => { arrived = result.current.refresh() })
    expect(result.current).toMatchObject({ data: { value: 1 }, loading: false })
    await answer('/a', { body: { value: 2 } })
    expect(result.current.data).toEqual({ value: 2 })
    expect(await arrived).toBe(true)

    act(() => { arrived = result.current.refresh() })
    await answer('/a', { status: 400 })
    expect(result.current).toMatchObject({ data: { value: 2 }, failed: false })
    expect(await arrived).toBe(false)
  })

  it.each(['Forbidden', 'Clinic access denied'])('takes the numbers away when the server says "%s"', async (error) => {
    const { result } = render('/a')
    await answer('/a', { body: { value: 1 } })

    act(() => { void result.current.refresh() })
    await answer('/a', { status: 403, body: { error } })
    expect(result.current).toMatchObject({ data: null, failed: true })
  })

  it('keeps them when the session is being renewed', async () => {
    const { result } = render('/a')
    await answer('/a', { body: { value: 1 } })

    act(() => { void result.current.refresh() })
    await answer('/a', { status: 401, body: { error: 'Unauthorized' } })
    expect(result.current).toMatchObject({ data: { value: 1 }, failed: false })
  })

  it('keeps the notice while it tries again by itself', async () => {
    const { result } = render('/a')
    await answer('/a', { status: 400 })
    act(() => { void result.current.refresh() })
    expect(result.current).toMatchObject({ loading: false, failed: true })
    await answer('/a', { status: 400 })
    expect(result.current).toMatchObject({ loading: false, failed: true })
  })

  it('says that it failed and can try again', async () => {
    const { result } = render('/a')
    await answer('/a', { status: 400 })
    expect(result.current).toMatchObject({ data: null, loading: false, failed: true })

    act(() => { result.current.retry() })
    expect(result.current).toMatchObject({ loading: true, failed: false })
    await answer('/a', { body: { value: 2 } })
    expect(result.current).toMatchObject({ data: { value: 2 }, failed: false })
  })

  it('ignores an answer that arrives after a newer question', async () => {
    const { result, rerender } = render('/year')
    rerender({ url: '/today' })
    await answer('/today', { body: { value: 1 } })
    await answer('/year', { body: { value: 365 } })
    expect(result.current.data).toEqual({ value: 1 })
  })

  it('never shows the numbers of one period under another one', async () => {
    const { result, rerender } = render('/may')
    await answer('/may', { body: { value: 1 } })
    rerender({ url: '/june' })
    expect(result.current).toMatchObject({ data: null, loading: true, refreshing: false })
  })

  it('can keep the previous numbers, marked as old, until the new ones arrive', async () => {
    const { result, rerender } = render('/day', { keepPrevious: true })
    await answer('/day', { body: { value: 1 } })
    rerender({ url: '/week' })
    expect(result.current).toMatchObject({ data: { value: 1 }, refreshing: true, loading: false })
    await answer('/week', { body: { value: 7 } })
    expect(result.current).toMatchObject({ data: { value: 7 }, refreshing: false })
  })

  it('does not blame a new question for the failure of the previous one', async () => {
    const { result, rerender } = render('/day')
    await answer('/day', { status: 400 })
    rerender({ url: '/week' })
    expect(result.current).toMatchObject({ loading: true, failed: false })
  })

  it('refreshes by itself and keeps the numbers when that refresh fails', async () => {
    vi.useFakeTimers()
    const { result } = render('/a', { autoRefresh: true })
    await answer('/a', { body: { value: 1 } })

    act(() => { vi.advanceTimersByTime(REFRESH_EVERY_MS) })
    expect(result.current).toMatchObject({ data: { value: 1 }, loading: false })
    await answer('/a', { status: 400 })
    expect(result.current).toMatchObject({ data: { value: 1 }, failed: false })

    act(() => { vi.advanceTimersByTime(REFRESH_EVERY_MS) })
    await answer('/a', { body: { value: 2 } })
    expect(result.current.data).toEqual({ value: 2 })
  })

  it('does not refresh by itself unless it is asked to', async () => {
    vi.useFakeTimers()
    render('/a')
    await answer('/a', { body: { value: 1 } })
    act(() => { vi.advanceTimersByTime(REFRESH_EVERY_MS * 3) })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
