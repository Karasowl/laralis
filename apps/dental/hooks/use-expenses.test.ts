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
const RENT = { id: 'rent', expense_date: '2026-12-01', description: 'Renta', parent_deleted: true }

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
    expect(await save(() => Response.json({ error: 'Unauthorized' }, { status: 401 }))).toBe('sessionError')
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
    expect(toastError).toHaveBeenCalledWith('messages.deleteError', { description: 'messages.noConnection' })
    await waitFor(() => expect(result.current.expenses).toHaveLength(0))
  })

  it('sends the id of the form, so the server does not store twice what had no answer', async () => {
    const { result } = await load()
    await act(async () => { await result.current.createExpense({ category: 'Otros' } as ExpenseFormData, 'n1') })
    expect(sent).toEqual([{ method: 'POST', url: '/api/expenses?clinicId=A', body: { category: 'Otros', id: 'n1', clinic_id: 'A' } }])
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

  /** The list has the rent, each change gets its answer, and what is read from here on waits for `gate` */
  const withSlowReadings = async (answer: Response) => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [RENT] }))
    const view = await load()
    const gate = Promise.withResolvers<Response>()
    vi.mocked(fetch).mockImplementation(async (_url, init) => (init?.method ? answer : (await gate.promise).clone()))
    return { ...view, gate }
  }
  const ids = (view: { result: { current: ReturnType<typeof useExpenses> } }) => view.result.current.expenses.map(({ id }) => id)

  it.each([
    ['createExpense', { id: 'gloves', expense_date: '2026-12-20' }, ['gloves', 'rent']],
    ['createExpense', { id: 'gloves', expense_date: '2026-11-20' }, ['rent', 'gloves']],
    ['updateExpense', { ...RENT, description: 'Renta nueva' }, ['rent']],
    ['deleteExpense', undefined, []],
  ] as const)('%s ends with its own answer, without waiting for the list to be read again', async (action, saved, shown) => {
    const view = await withSlowReadings(Response.json({ data: saved }))
    const run = view.result.current[action] as (...args: unknown[]) => Promise<boolean>
    await act(async () => { expect(await (action === 'createExpense' ? run({}) : run('rent', {}))).toBe(true) })
    expect(toastSuccess).toHaveBeenCalledTimes(1)
    expect(view.result.current).toMatchObject({ isSubmitting: false, listLoading: false, outdated: false })
    expect(ids(view)).toEqual(shown)
    if (action === 'updateExpense') expect(view.result.current.expenses[0]).toMatchObject({ description: 'Renta nueva', parent_deleted: true })
    await act(async () => { view.gate.resolve(Response.json({ data: [{ id: 'read again' }] })) })
    await waitFor(() => expect(ids(view)).toEqual(['read again']))
  })

  it('says that the list is not up to date when it could not be read again after saving', async () => {
    const view = await withSlowReadings(Response.json({ data: { id: 'gloves', expense_date: '2026-12-20' } }))
    await act(async () => { await view.result.current.createExpense({} as ExpenseFormData) })
    await act(async () => { view.gate.resolve(Response.json({ error: 'Internal server error' }, { status: 400 })) })
    await waitFor(() => expect(view.result.current.outdated).toBe(true))
    expect(ids(view)).toEqual(['gloves', 'rent'])
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [RENT] }))
    await act(async () => { await view.result.current.refresh() })
    expect(view.result.current.outdated).toBe(false)
  })

  it('says that there is no connection when nothing answered', async () => {
    const { result } = await load()
    vi.mocked(fetch).mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    await act(async () => { await result.current.createExpense({} as ExpenseFormData) })
    expect(toastError.mock.lastCall).toEqual(['messages.createError', { description: 'messages.noConnection' }])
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
