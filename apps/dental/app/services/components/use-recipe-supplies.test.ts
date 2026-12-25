import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { portionCostCents, useClinicSupplies } from './use-recipe-supplies'

const supplies = [{ id: 's1', name: 'Resina' }]
const found = (data: unknown[]) => new Response(JSON.stringify({ data }))
const pending = () => new Promise<Response>(() => {})
let answer: () => Response | Promise<Response>
const request = vi.fn(async (_address: string) => answer())

beforeEach(() => {
  request.mockClear()
  answer = () => found(supplies)
  vi.stubGlobal('fetch', request)
})

// Every test starts with nothing remembered, with the same setting that the app gives to all its lists
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map(), keepPreviousData: true, shouldRetryOnError: false } }, children)
const read = (enabled = true) =>
  renderHook(({ clinicId }) => useClinicSupplies(clinicId, enabled), {
    wrapper,
    initialProps: { clinicId: 'norte' as string | undefined },
  })

describe('useClinicSupplies', () => {
  it('does not ask for the supplies when the person can only look at the services', async () => {
    const { result } = read(false)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current).toMatchObject({ supplies: [], loading: false, loadFailed: false })
    expect(request).not.toHaveBeenCalled()
  })

  it('brings the supplies of the clinic to whoever can put them in a service', async () => {
    const { result } = read()
    await waitFor(() => expect(result.current).toMatchObject({ supplies, loading: false, loadFailed: false }))
    expect(request.mock.calls.map(([address]) => address)).toEqual(['/api/supplies?clinicId=norte'])
  })

  it('tells the supplies that are on their way from the ones that could not be read and from having none', async () => {
    answer = () => new Response('{"error":"Service Unavailable"}', { status: 503 })
    const { result, rerender } = read()
    expect(result.current).toMatchObject({ supplies: [], loading: true, loadFailed: false })
    await waitFor(() => expect(result.current).toMatchObject({ supplies: [], loading: false, loadFailed: true }))

    answer = pending
    act(() => void result.current.retry())
    expect(result.current).toMatchObject({ loading: true, loadFailed: false })

    answer = () => found([])
    rerender({ clinicId: 'sur' })
    await waitFor(() => expect(result.current).toMatchObject({ supplies: [], loading: false, loadFailed: false }))
  })

  it('says again that they could not be read when trying again also fails, and forgets it when they arrive', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'))
    const { result } = read()
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
    await act(() => result.current.retry())
    expect(result.current).toMatchObject({ loading: false, loadFailed: true })

    answer = () => found(supplies)
    await act(() => result.current.retry())
    expect(result.current).toMatchObject({ supplies, loading: false, loadFailed: false })
  })

  it('counts them as on their way while the clinic is not known yet', () => {
    const { result, rerender } = read()
    rerender({ clinicId: undefined })
    expect(result.current).toMatchObject({ supplies: [], loading: true, loadFailed: false })
  })

  it('never offers the supplies of the clinic that was open before', async () => {
    const { result, rerender } = read()
    await waitFor(() => expect(result.current.supplies).toEqual(supplies))
    answer = pending
    rerender({ clinicId: 'sur' })
    expect(result.current).toMatchObject({ supplies: [], loading: true, loadFailed: false })
  })
})

it('has no cost of a portion while nobody said how many there are, which is not a cost of zero', () => {
  const gloves = { id: 'gloves', name: 'Guantes', price_cents: 19000, cost_per_portion_cents: 760, portions: 25 }
  expect(portionCostCents(gloves)).toBe(760)
  expect(portionCostCents({ ...gloves, portions: 0, cost_per_portion_cents: 0 })).toBeNull()
  // A sample that somebody gave them has portions and costs nothing
  expect(portionCostCents({ ...gloves, price_cents: 0, cost_per_portion_cents: 0 })).toBe(0)
})
