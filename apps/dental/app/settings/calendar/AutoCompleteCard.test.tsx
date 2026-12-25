import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'

const { state, toast } = vi.hoisted(() => ({
  state: { clinic: {} as Record<string, unknown>, permissions: [] as string[], refreshClinics: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ refreshClinics: state.refreshClinics }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: state.clinic }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: (permission: string) => state.permissions.includes(permission) }) }))

import { AutoCompleteCard } from './AutoCompleteCard'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)
const theSwitch = () => screen.getByRole('switch', { name: 'Marcarlas cada noche' }) as HTMLButtonElement
const request = vi.fn(async () => Response.json({ data: {} }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', request)
  state.clinic = { id: 'norte', name: 'Clínica Norte', auto_complete_appointments: true }
  state.permissions = ['settings.view', 'settings.edit']
})

describe('AutoCompleteCard', () => {
  it('shows what the clinic has stored, and what happens with the people who did not come', () => {
    render(<AutoCompleteCard />, { wrapper: inSpanish })
    expect(theSwitch().getAttribute('aria-checked')).toBe('true')
    screen.getByText('Marcar citas como hechas')
    screen.getByText(/También las de quien no vino, así que cancela antes esas citas\./)
  })

  it('is off in a clinic that never touched it', () => {
    state.clinic = { id: 'sur' }
    render(<AutoCompleteCard />, { wrapper: inSpanish })
    expect(theSwitch().getAttribute('aria-checked')).toBe('false')
  })

  it('stores the change and reads the clinic again, so it is the same when coming back', async () => {
    render(<AutoCompleteCard />, { wrapper: inSpanish })
    fireEvent.click(theSwitch())
    await waitFor(() => expect(state.refreshClinics).toHaveBeenCalledTimes(1))
    expect(request).toHaveBeenCalledWith('/api/clinics/norte', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ auto_complete_appointments: false }),
    }))
    expect(theSwitch().getAttribute('aria-checked')).toBe('false')
  })

  it('stays as it was when it was not stored', async () => {
    request.mockResolvedValueOnce(Response.json({ error: 'Forbidden' }, { status: 403 }))
    render(<AutoCompleteCard />, { wrapper: inSpanish })
    fireEvent.click(theSwitch())
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(theSwitch().getAttribute('aria-checked')).toBe('true')
    expect(state.refreshClinics).not.toHaveBeenCalled()
  })

  it('is only for whoever sees the settings of the clinic, and only moves for whoever changes them', () => {
    state.permissions = ['settings.view']
    const { unmount } = render(<AutoCompleteCard />, { wrapper: inSpanish })
    expect(theSwitch().disabled).toBe(true)
    unmount()
    state.permissions = []
    expect(render(<AutoCompleteCard />, { wrapper: inSpanish }).container.textContent).toBe('')
  })
})
