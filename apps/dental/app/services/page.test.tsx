import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toast, ensureReady } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  ensureReady: vi.fn(async () => ({ allowed: false })),
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte' } }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => true, loading: false, error: null }) }))
vi.mock('@/lib/requirements/useGuard', () => ({ useRequirementsGuard: () => ({ ensureReady, checking: false }) }))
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
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('please_import_supplies'))
    expect(screen.queryByRole('dialog')).toBeNull()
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
})
