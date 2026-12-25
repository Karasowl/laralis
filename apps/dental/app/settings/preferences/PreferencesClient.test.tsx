import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'

const { state, toast } = vi.hoisted(() => ({
  state: { permissions: ['settings.view'], setTheme: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-themes', () => ({ useTheme: () => ({ theme: 'dark', themes: ['light', 'dark', 'system'], setTheme: state.setTheme }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: (permission: string) => state.permissions.includes(permission) }) }))

import { PreferencesClient } from './PreferencesClient'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')
// The browser of the tests does not have them
Element.prototype.scrollIntoView = vi.fn()
Element.prototype.hasPointerCapture = vi.fn()

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)
const request = vi.fn<typeof fetch>(async () => Response.json({ success: true }))
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const choose = async (language: string) => {
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Idioma' }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('option', { name: language }))
}

beforeEach(() => {
  vi.clearAllMocks()
  state.permissions = ['settings.view']
  vi.stubGlobal('fetch', request)
})

describe('PreferencesClient', () => {
  it('has only what does something, and leads to the alerts of this device', () => {
    const { container } = render(<PreferencesClient />, { wrapper: inSpanish })
    expect(container.textContent).not.toMatch(/zona horaria|Avisos para ti|este equipo/i)
    expect(container.textContent).toContain('Las alertas de este dispositivo se prenden en Notificaciones.')
    expect(screen.getByRole('link', { name: 'Notificaciones' }).getAttribute('href')).toBe('/settings/notifications')
    // It opens at once, because the language and the theme are already the ones of the screen
    expect(request).not.toHaveBeenCalled()
  })

  it('does not lead to a page that this person cannot open', () => {
    state.permissions = []
    render(<PreferencesClient />, { wrapper: inSpanish })
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('has nothing to save when the language is changed and put back', async () => {
    render(<PreferencesClient />, { wrapper: inSpanish })
    expect(button('Guardar').disabled).toBe(true)
    await choose('Inglés')
    expect(button('Guardar').disabled).toBe(false)
    fireEvent.click(button('Revertir cambios'))
    expect(button('Guardar').disabled).toBe(true)
    expect(screen.getByRole('combobox', { name: 'Idioma' }).textContent).toBe('Español')
  })

  it('sends only the language and the theme', async () => {
    request.mockResolvedValueOnce(Response.json({ error: 'x' }, { status: 500 }))
    render(<PreferencesClient />, { wrapper: inSpanish })
    await choose('Inglés')
    fireEvent.click(button('Guardar'))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ locale: 'en', theme: 'dark' })
    // It was not saved, so it can be tried again
    expect(button('Guardar').disabled).toBe(false)
  })
})
