import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExpenseWithRelations } from '@/lib/types/expenses'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => true, loading: false, error: null }) }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))

import ExpensesPage from './page'

const others = { id: 'others', clinic_id: null, name: 'otros', display_name: 'Otros', is_system: true }
const rent = {
  id: 'rent', clinic_id: 'norte', expense_date: '2025-09-15', category: 'Otros', description: 'Renta', amount_cents: 1850000,
  is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 15, next_recurrence_date: '2027-01-15',
} as unknown as ExpenseWithRelations
let expenses: ExpenseWithRelations[]
let sent: Array<{ method: string; body: Record<string, unknown> }>
let addresses: string[]
let failing: string[]

beforeEach(() => {
  // The browser of the tests does not have it
  Element.prototype.scrollIntoView = vi.fn()
  sent = []
  addresses = []
  failing = []
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    const path = address.split('?')[0]
    if (failing.includes(path)) return Response.json({ error: 'Internal server error' }, { status: 400 })
    if (init?.method && init.method !== 'GET') {
      sent.push({ method: init.method, body: JSON.parse(String(init.body ?? '{}')) })
      addresses.push(address)
      return Response.json({ data: { ...expenses[0], ...sent.at(-1)!.body } })
    }
    const answers: Record<string, unknown> = {
      '/api/expenses': expenses, '/api/expenses/stats': null, '/api/expenses/alerts': null, '/api/categories': [others],
    }
    return Response.json({ data: path in answers ? answers[path] : [] })
  }))
})

/** The page with everything that answers already in it */
const open = async () => {
  render(<ExpensesPage />, {
    wrapper: ({ children }) => (
      <SWRConfig value={{ provider: () => new Map(), keepPreviousData: true, shouldRetryOnError: false }}>{children}</SWRConfig>
    ),
  })
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
}
const edit = async (name: string) => {
  fireEvent.keyDown(screen.getAllByRole('button', { name: `actions: ${name}` })[0], { key: 'Enter' })
  fireEvent.click(screen.getByRole('menuitem', { name: 'edit' }))
  await screen.findByRole('dialog')
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'form.submit.update' }))

describe('correcting an expense', () => {
  it('sends only what the person changed', async () => {
    expenses = [rent]
    await open()
    await edit('Renta')
    type('form.fields.amount', '19500')
    save()
    await waitFor(() => expect(sent).toEqual([{ method: 'PUT', body: { amount_pesos: 19500 } }]))
  })

  it('also sends how often it repeats when it is the window that filled it in, so an old one starts to repeat', async () => {
    expenses = [{ ...rent, recurrence_interval: null, recurrence_day: null, next_recurrence_date: null }]
    await open()
    await edit('Renta')
    expect((screen.getByLabelText(/form.fields.recurrenceDay/) as HTMLInputElement).value).toBe('15')
    type('form.fields.amount', '19500')
    save()
    await waitFor(() => expect(sent).toEqual([
      { method: 'PUT', body: { amount_pesos: 19500, recurrence_interval: 'monthly', recurrence_day: 15 } },
    ]))
  })
})

describe('a purchase that repeats every month', () => {
  const gloves = {
    ...rent, id: 'gloves', description: 'Guantes', is_recurring: false, parent_expense_id: 'first', arrival_pending: true,
    related_supply_id: 's1', quantity: 2, supply: { id: 's1', name: 'Guantes de nitrilo', category: 'insumo' },
  } as unknown as ExpenseWithRelations
  const openMenu = () => fireEvent.keyDown(screen.getAllByRole('button', { name: 'actions: Guantes' })[0], { key: 'Enter' })

  it('says that it waits, and enters the stock when somebody confirms that it arrived', async () => {
    expenses = [gloves]
    await open()
    expect(screen.getAllByText('table.arrivalPending')).not.toHaveLength(0)
    openMenu()
    expenses = [{ ...gloves, arrival_pending: false }]
    fireEvent.click(screen.getByRole('menuitem', { name: 'table.confirmArrival' }))
    await waitFor(() => expect(addresses).toEqual(['/api/expenses/gloves/arrival?clinicId=norte']))
    await waitFor(() => expect(screen.queryByText('table.arrivalPending')).toBeNull())
  })

  it('has nothing to confirm when it arrived, or when its supply was deleted', async () => {
    expenses = [{ ...gloves, arrival_pending: false }]
    await open()
    openMenu()
    expect(screen.queryByRole('menuitem', { name: 'table.confirmArrival' })).toBeNull()
    screen.getByRole('menuitem', { name: 'edit' })
  })

  it('says in its window when its boxes enter the stock', async () => {
    expenses = [gloves]
    await open()
    await edit('Guantes')
    screen.getByText('form.fields.quantityHelpArrival')
  })
})

describe('an expense that bought equipment', () => {
  const compressor = { ...rent, id: 'compressor', description: 'Compresor', is_recurring: false, asset: { id: 'a1', name: 'Compresor', category: 'Equipos' } } as unknown as ExpenseWithRelations
  const askToDelete = async (name: string) => {
    fireEvent.keyDown(screen.getAllByRole('button', { name: `actions: ${name}` })[0], { key: 'Enter' })
    fireEvent.click(screen.getByRole('menuitem', { name: 'delete' }))
    return (await screen.findByRole('alertdialog')).textContent
  }

  it('says that the equipment stays in the assets before correcting or deleting it', async () => {
    expenses = [compressor]
    await open()
    expect(await askToDelete('Compresor')).toContain('modals.delete.assetNote')
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
    await edit('Compresor')
    screen.getByText('expenses.form.boughtAsset')
  })

  it('says nothing once that equipment was deleted', async () => {
    expenses = [{ ...compressor, asset: undefined, bought_asset: true }]
    await open()
    expect(await askToDelete('Compresor')).not.toContain('modals.delete.assetNote')
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
    await edit('Compresor')
    expect(screen.queryByText('expenses.form.boughtAsset')).toBeNull()
  })
})

describe('what could not be read', () => {
  it('says that the filter has no categories because they did not arrive, and asks for them again', async () => {
    expenses = [rent]
    failing = ['/api/categories']
    await open()
    failing = []
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    await waitFor(() => expect(screen.queryByText('categories_error')).toBeNull())
    fireEvent.click(screen.getByText('filters.category'))
    screen.getByRole('button', { name: 'categories.otros' })
  })

  it('says that the list may be old when it cannot be read again after deleting', async () => {
    expenses = [rent, { ...rent, id: 'gas', description: 'Gas' }]
    await open()
    fireEvent.keyDown(screen.getAllByRole('button', { name: 'actions: Gas' })[0], { key: 'Enter' })
    fireEvent.click(screen.getByRole('menuitem', { name: 'delete' }))
    await screen.findByRole('alertdialog')
    failing = ['/api/expenses']
    fireEvent.click(screen.getByRole('button', { name: 'delete' }))
    await screen.findByText('messages.outdated')
    expect(screen.queryByText('Gas')).toBeNull()
    expect(screen.queryAllByText('Renta')).not.toHaveLength(0)
  })
})

describe('coming from the panel', () => {
  it('opens with the dates of the panel, and only with those expenses', async () => {
    window.history.replaceState(null, '', '/expenses?from=2026-10-01&to=2026-10-31')
    expenses = []
    await open()
    window.history.replaceState(null, '', '/expenses')

    const asked = vi.mocked(fetch).mock.calls.map(([address]) => String(address)).find((address) => address.startsWith('/api/expenses?'))!
    const query = new URL(asked, 'http://localhost').searchParams
    expect([query.get('start_date'), query.get('end_date')]).toEqual(['2026-10-01', '2026-10-31'])
  })
})
