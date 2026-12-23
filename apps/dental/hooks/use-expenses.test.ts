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
  const view = renderHook(() => useExpenses())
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
})
