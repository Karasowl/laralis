import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toast, guard, access } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  guard: { ensureReady: vi.fn(async () => ({ allowed: false })), checking: false },
  access: { can: (_permission: string): boolean => true, loading: false, error: null },
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => access }))
vi.mock('@/lib/requirements/useGuard', () => ({ useRequirementsGuard: () => guard }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('./components/ServicesTable', () => ({ ServicesTable: () => null }))
vi.mock('./components/ServiceEditorModal', () => ({ ServiceEditorModal: () => <div role="dialog" aria-label="editor" /> }))

import ServicesPage from './page'

type Reply = () => Response | Promise<Response>
const failed: Reply = () => Response.json({ error: 'Service Unavailable' }, { status: 503 })
const pending: Reply = () => new Promise<Response>(() => {})
const found = (data: unknown): Reply => () => Response.json({ data })
let replies: Record<string, Reply>

beforeEach(() => {
  vi.clearAllMocks()
  access.can = () => true
  guard.checking = false
  replies = {
    '/api/services': () => Response.json([]),
    '/api/supplies': found([]),
    '/api/categories': found([]),
    '/api/settings/time': found(null),
  }
  vi.stubGlobal('fetch', vi.fn(async (address: string) => (replies[address.split('?')[0]] ?? failed)()))
})

/** The page with everything that answers already in it */
const open = async () => {
  render(<ServicesPage />, {
    wrapper: ({ children }) => (
      <SWRConfig value={{ provider: () => new Map(), keepPreviousData: true, shouldRetryOnError: false }}>{children}</SWRConfig>
    ),
  })
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

const service = (id: string, fixed_cost_cents: number, est_minutes = 30) => ({ id, name: id, est_minutes, fixed_cost_cents })
const warning = () => screen.queryByText(/^time_settings_warning/)?.textContent

describe('ServicesPage', () => {
  it.each([
    ['are still arriving', pending],
    ['could not be read', failed],
  ])('opens a new service when the supplies %s, instead of asking for the first ones', async (_case, reply) => {
    replies['/api/supplies'] = reply
    await open()
    press('add_service')
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'editor' })).toBeTruthy())
    expect(toast.info).not.toHaveBeenCalled()
  })

  it('asks for the first supplies when the clinic has none', async () => {
    await open()
    press('add_service')
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('supplies_first'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the keyboard on the button while it looks for the first supplies', async () => {
    guard.checking = true
    await open()
    const button = screen.getByRole('button', { name: 'add_service' }) as HTMLButtonElement
    // The browser takes the keyboard away from a button that gets disabled
    expect(button.disabled).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(guard.ensureReady).not.toHaveBeenCalled()
  })

  it('offers the discount for every service only to who can set prices', async () => {
    replies['/api/services'] = () => Response.json([service('limpieza', 12720)])
    await open()
    expect(screen.getByRole('button', { name: 'apply_bulk_discount' })).toBeTruthy()
    cleanup()
    access.can = (permission) => permission !== 'services.set_prices'
    await open()
    expect(screen.queryByRole('button', { name: 'apply_bulk_discount' })).toBeNull()
    expect(screen.getByRole('button', { name: 'manage_categories' })).toBeTruthy()
  })

  it('says that the categories could not be read, and reads them again when the person asks', async () => {
    replies['/api/categories'] = failed
    await open()
    press('manage_categories')
    expect(screen.getByRole('alert').textContent).toContain('categories_error')
    replies['/api/categories'] = found([{ id: 'c1', name: 'corona', display_name: 'Coronas' }])
    press('retry')
    await waitFor(() => expect(screen.getByText('Coronas')).toBeTruthy())
    expect(screen.queryByRole('alert')).toBeNull()

    // A later failure leaves the list as it was
    replies['/api/categories'] = failed
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Implantes' } })
    press('addCategory')
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    expect(screen.getByText('Coronas')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['to complete the costs, to whoever can do it', () => true, 'time_settings_warning'],
    ['to ask for it, to whoever can only look', (permission: string) => permission === 'services.view', 'time_settings_warning_view_only'],
  ])('says %s, when the minutes of the clinic cost nothing', async (_case, can, text) => {
    access.can = can
    replies['/api/services'] = () => Response.json([service('sin minutos', 0, 0), service('limpieza', 0)])
    await open()
    expect(warning()).toBe(text)
  })

  it.each([
    ['the minutes have a cost', () => Response.json([service('limpieza', 12720)])],
    ['there are no services', () => Response.json([])],
    ['the services could not be read', failed],
  ])('does not say that the cost of the minutes is missing when %s', async (_case, reply) => {
    replies['/api/services'] = reply
    await open()
    expect(warning()).toBeUndefined()
  })
})
