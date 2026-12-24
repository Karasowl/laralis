import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const crud = vi.hoisted(() => ({
  items: [] as Array<Record<string, unknown>>,
  response: undefined as unknown,
  loading: false,
  handleCreate: vi.fn(),
  handleUpdate: vi.fn(),
  handleDelete: vi.fn(),
  refresh: vi.fn(async () => {}),
}))
const toastError = vi.hoisted(() => vi.fn())
vi.mock('./use-swr-crud', () => ({ useSwrCrud: () => crud }))
vi.mock('./use-toast', () => ({ useToast: () => ({ toast: toastError }) }))

import { useFixedCosts, type FixedCost } from './use-fixed-costs'

const cost = (clinic_id: string, amount_cents: number) => ({ id: `${clinic_id}-${amount_cents}`, clinic_id, amount_cents })
let summaryReply: () => Response

/** What matters here of the options of the app, with a memory of its own for each test */
const options = { provider: () => new Map(), keepPreviousData: true }
const wrapper = ({ children }: { children: ReactNode }) => createElement(SWRConfig, { value: options }, children)
const readWithAssets = (clinicId = 'A') =>
  renderHook((clinic: string) => useFixedCosts({ clinicId: clinic, withAssets: true }), { wrapper, initialProps: clinicId })

beforeEach(() => {
  toastError.mockClear()
  Object.assign(crud, { items: [cost('A', 1850000), cost('A', 1525050)], response: {}, loading: false })
  for (const change of [crud.handleCreate, crud.handleUpdate, crud.handleDelete]) change.mockReset().mockResolvedValue(true)
  crud.refresh.mockClear()
  summaryReply = () => Response.json({ data: { monthly_depreciation_cents: 210000, asset_count: 2 } })
  vi.stubGlobal('fetch', vi.fn(async () => summaryReply()))
})

afterEach(() => { vi.useRealTimers() })

describe('useFixedCosts', () => {
  it('adds the costs and the depreciation of the assets', async () => {
    const { result } = readWithAssets()
    expect(result.current.summary.totalCents).toBeNull()
    await waitFor(() => expect(result.current.summary.totalCents).toBe(3585050))
    expect(result.current.summary).toMatchObject({ manualCents: 3375050, manualCount: 2, depreciationCents: 210000, assetCount: 2 })
  })

  it('leaves the total unknown when the depreciation cannot be read, without a second notice', async () => {
    summaryReply = () => Response.json({ error: 'Forbidden' }, { status: 403 })
    const { result } = readWithAssets()
    await waitFor(() => expect(result.current.summary.depreciationFailed).toBe(true))
    expect(result.current.summary).toMatchObject({ manualCents: 3375050, depreciationCents: null, totalCents: null })
    expect(toastError).not.toHaveBeenCalled()
  })

  it('reads the depreciation again with the list when the person comes back, so the total never joins new costs with an old one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { result } = readWithAssets()
    await waitFor(() => expect(result.current.summary.depreciationCents).toBe(210000))
    summaryReply = () => Response.json({ data: { monthly_depreciation_cents: 710000, asset_count: 3 } })
    act(() => {
      vi.advanceTimersByTime(10_000)
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(result.current.summary.totalCents).toBe(4085050))
  })

  it('does not add the assets of the previous clinic while the ones of the new clinic arrive', async () => {
    const { result, rerender } = readWithAssets()
    await waitFor(() => expect(result.current.summary.depreciationCents).toBe(210000))
    rerender('B')
    expect(result.current.summary.depreciationCents).toBeNull()
  })

  it('never shows a zero or the costs of another clinic while the new ones arrive', () => {
    Object.assign(crud, { items: [cost('A', 1850000)], loading: true })
    const { result } = renderHook(() => useFixedCosts({ clinicId: 'B' }))
    expect(result.current).toMatchObject({ fixedCosts: [], loading: true, failed: false })
    expect(result.current.summary.manualCents).toBeNull()
  })

  it('says that the list failed instead of showing an empty one', () => {
    Object.assign(crud, { items: [], response: undefined })
    const { result } = renderHook(() => useFixedCosts({ clinicId: 'A' }))
    expect(result.current).toMatchObject({ failed: true, loading: false })
    expect(result.current.summary.manualCents).toBeNull()
  })

  it('does not read the assets for a screen that only needs the list', () => {
    renderHook(() => useFixedCosts({ clinicId: 'A' }))
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the clinic of the cost when it changes', async () => {
    const { result } = renderHook(() => useFixedCosts({ clinicId: 'A' }))
    const changes = { category: 'rent', concept: 'Renta', amount_cents: 100 }
    await result.current.updateFixedCost({ id: 'c1', clinic_id: 'A' } as FixedCost, changes)
    expect(crud.handleUpdate).toHaveBeenCalledWith('c1', { ...changes, clinic_id: 'A' })
  })

  it('reads the list again when a change fails, because it may have arrived without its answer', async () => {
    const { result } = renderHook(() => useFixedCosts({ clinicId: 'A' }))
    const [rent] = crud.items as unknown as FixedCost[]
    const changes = { category: 'rent', concept: 'Renta', amount_cents: 100 }
    expect(await result.current.createFixedCost(changes, 'new')).toBe(true)
    expect(crud.handleCreate).toHaveBeenCalledWith({ ...changes, id: 'new' })
    expect(crud.refresh).not.toHaveBeenCalled()

    for (const change of [crud.handleCreate, crud.handleUpdate, crud.handleDelete]) change.mockResolvedValue(false)
    expect(await result.current.createFixedCost(changes)).toBe(false)
    expect(await result.current.updateFixedCost(rent, changes)).toBe(false)
    expect(await result.current.deleteFixedCost(rent)).toBe(false)
    expect(crud.refresh).toHaveBeenCalledTimes(3)
  })

  it('sends the clinic of the cost when it is deleted', async () => {
    const { result } = renderHook(() => useFixedCosts({ clinicId: 'A' }))
    await result.current.deleteFixedCost({ id: 'c1', clinic_id: 'A' } as FixedCost)
    expect(crud.handleDelete).toHaveBeenCalledWith('c1?clinicId=A')
  })
})
