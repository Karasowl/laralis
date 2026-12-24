import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePanelQuery } from './use-panel-query'

/** A request hook that keeps its own answer, shares it and goes on after it stops waiting for it. */
const shared = vi.hoisted(() => ({
  data: null as { value: number } | null,
  loading: false,
  finish: (() => {}) as (answer: { success: boolean; data?: unknown; error?: string }) => void,
}))
vi.mock('@/hooks/use-api', () => ({
  useApi: () => ({
    data: shared.data,
    loading: shared.loading,
    execute: () => new Promise((resolve) => { shared.finish = resolve }),
  }),
}))

beforeEach(() => { Object.assign(shared, { data: null, loading: true }) })

const render = () => renderHook(() => usePanelQuery<{ value: number }>('/a'))
const finish = (reply: { success: boolean; data?: unknown; error?: string }) => act(async () => { shared.finish(reply) })

describe('usePanelQuery over a request hook that shares its answers', () => {
  it('waits for an answer that takes longer than the request hook does', async () => {
    const { result, rerender } = render()
    await finish({ success: false, error: 'No connection' })
    expect(result.current).toMatchObject({ data: null, loading: true, failed: false })

    Object.assign(shared, { data: { value: 1 }, loading: false })
    rerender()
    expect(result.current).toMatchObject({ data: { value: 1 }, loading: false, failed: false })
  })

  it('says that it failed when the request hook gives up', async () => {
    const { result, rerender } = render()
    await finish({ success: false, error: 'No connection' })
    shared.loading = false
    rerender()
    expect(result.current).toMatchObject({ data: null, loading: false, failed: true })
  })

  it('shows what the request hook asked again after a change', async () => {
    const { result, rerender } = render()
    Object.assign(shared, { data: { value: 1 }, loading: false })
    await finish({ success: true, data: { value: 1 } })
    shared.data = { value: 2 }
    rerender()
    expect(result.current.data).toEqual({ value: 2 })
  })

  it('takes the numbers away when the denial comes translated', async () => {
    const { result } = render()
    Object.assign(shared, { data: { value: 1 }, loading: false })
    await finish({ success: true, data: { value: 1 } })
    act(() => { void result.current.refresh() })
    await finish({ success: false, error: 'connection.forbidden' })
    expect(result.current).toMatchObject({ data: null, failed: true })
  })
})
