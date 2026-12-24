import { createElement, type ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toastSuccess, toastError } = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'A' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'A' } }) }))

import { useExpenses } from './use-expenses'
import type { ExpenseFormData } from '@/lib/types/expenses'

const sent: Array<{ method: string; url: string; body: Record<string, unknown> }> = []

// Every test starts with nothing remembered, with the same settings that the app gives to all its lists
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map(), keepPreviousData: true, shouldRetryOnError: false } }, children)

beforeEach(() => {
  sent.length = 0
  toastSuccess.mockClear()
  toastError.mockClear()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') sent.push({ method: init.method, url, body: JSON.parse(String(init.body ?? '{}')) })
    return Response.json({ data: [] })
  }))
})

const load = async () => {
  const view = renderHook(() => useExpenses(), { wrapper })
  await waitFor(() => expect(view.result.current.loading).toBe(false))
  return view
}

describe('useExpenses', () => {
  it('tells the server which links the person removed when editing', async () => {
    const { result } = await load()
    const values: Partial<ExpenseFormData> = {
      category: 'Otros', vendor: '', related_supply_id: undefined, quantity: undefined,
      related_fixed_cost_id: undefined, campaign_id: undefined, is_recurring: false, recurrence_interval: undefined,
    }
    await act(async () => { await result.current.updateExpense('e1', values) })
    expect(sent).toEqual([{
      method: 'PUT', url: '/api/expenses/e1?clinicId=A',
      body: {
        category: 'Otros', vendor: '', related_supply_id: null, quantity: null,
        related_fixed_cost_id: null, campaign_id: null, is_recurring: false, recurrence_interval: null,
      },
    }])
  })

  it('explains in the language of the person why it could not save', async () => {
    const { result } = await load()
    const save = async (reply: () => Response | Promise<Response>) => {
      vi.mocked(fetch).mockImplementationOnce(async () => reply())
      await act(async () => { await result.current.createExpense({ category: 'Otros' } as ExpenseFormData) })
      return toastError.mock.lastCall?.[0]
    }
    expect(await save(() => Response.json({ error: 'Esa categoría ya no existe.' }, { status: 400 }))).toBe('Esa categoría ya no existe.')
    // These texts come in English or from the browser
    expect(await save(() => Response.json({ error: 'Internal server error' }, { status: 500 }))).toBe('messages.createError')
    expect(await save(() => Promise.reject(new TypeError('Failed to fetch')))).toBe('messages.createError')
  })

  it('reads the list again after a failure, because the change may have arrived without its answer', async () => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [{ id: 'e1' }] }))
    const { result } = await load()
    expect(result.current.expenses).toHaveLength(1)
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === 'DELETE') throw new TypeError('Failed to fetch')
      return Response.json({ data: [] })
    })
    await act(async () => { expect(await result.current.deleteExpense('e1')).toBe(false) })
    expect(toastError).toHaveBeenCalledWith('messages.deleteError')
    await waitFor(() => expect(result.current.expenses).toHaveLength(0))
  })

  it('repeats the id when the person saves again what had no answer, so the server does not store it twice', async () => {
    const { result } = await load()
    const ids: unknown[] = []
    const save = async (category: string, answered: boolean) => {
      vi.mocked(fetch).mockImplementationOnce(async (_url, init) => {
        ids.push(JSON.parse(String(init?.body)).id)
        if (!answered) throw new TypeError('Failed to fetch')
        return Response.json({ data: { id: 'new', category } }, { status: 201 })
      })
      await act(async () => { await result.current.createExpense({ category } as ExpenseFormData) })
    }
    await save('Otros', false)
    await save('Otros', true)
    // The same purchase another day, and a different one, are new expenses
    await save('Otros', false)
    await save('Servicios', true)
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(ids[1]).toBe(ids[0])
    expect(new Set(ids).size).toBe(3)
  })

  it('keeps the expenses of the last filter when the answer of a previous one arrives late', async () => {
    const { result } = await load()
    const slow = Promise.withResolvers<void>()
    vi.mocked(fetch).mockImplementation(async (url) => {
      const category = new URL(String(url), 'http://app').searchParams.get('category')
      if (category === 'Servicios') await slow.promise
      return Response.json({ data: [{ id: `one of ${category}`, category }] })
    })
    act(() => result.current.setFilters({ category: 'Servicios' }))
    expect(result.current).toMatchObject({ listLoading: true, expenses: [] })
    act(() => result.current.setFilters({ category: 'Otros' }))
    await waitFor(() => expect(result.current.expenses).toHaveLength(1))
    await act(async () => { slow.resolve(); await new Promise((done) => setTimeout(done, 20)) })
    expect(result.current.expenses.map((expense) => expense.id)).toEqual(['one of Otros'])
  })

  it('says that the list failed instead of giving an empty one, and recovers', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = await load()
    expect(result.current).toMatchObject({ listFailed: true, statsFailed: true, alertsFailed: true, listLoading: false })
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [{ id: 'e1' }] }))
    await act(async () => { await result.current.refresh() })
    expect(result.current).toMatchObject({ listFailed: false, statsFailed: false, alertsFailed: false })
    expect(result.current.expenses).toHaveLength(1)
  })

  it('keeps the list on screen while it is read again after saving', async () => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [{ id: 'e1' }] }))
    const { result } = await load()
    const loadings: boolean[] = []
    const gate = Promise.withResolvers<void>()
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === 'GET' || !init?.method) await gate.promise
      return Response.json({ data: [{ id: 'e1' }, { id: 'e2' }] })
    })
    let saving: Promise<boolean>
    act(() => { saving = result.current.createExpense({ category: 'Otros' } as ExpenseFormData) })
    await waitFor(() => expect(result.current.isSubmitting).toBe(true))
    loadings.push(result.current.listLoading)
    expect(result.current.expenses).toHaveLength(1)
    await act(async () => { gate.resolve(); await saving })
    expect(loadings).toEqual([false])
    expect(result.current.expenses).toHaveLength(2)
  })

  it('explains where the new expense is when the filters leave it out', async () => {
    const { result } = await load()
    act(() => result.current.setFilters({ category: 'Servicios' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const save = async (category: string) => {
      vi.mocked(fetch).mockImplementationOnce(async () => Response.json({ data: { id: 'new', category } }, { status: 201 }))
      await act(async () => { await result.current.createExpense({ category } as ExpenseFormData) })
      return toastSuccess.mock.lastCall
    }
    expect(await save('Servicios')).toEqual(['messages.createSuccess'])
    const [message, extra] = (await save('Otros')) ?? []
    expect([message, extra.description, extra.action.label]).toEqual(['messages.createSuccess', 'messages.hiddenByFilters', 'filters.reset'])
    act(() => extra.action.onClick())
    expect(result.current.filters).toEqual({})
  })
})
