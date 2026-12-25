import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { expect, it, vi } from 'vitest'
import messages from '@/messages/es.json'

vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte', name: 'Clínica Norte' } }) }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/ui/PageHeader', () => ({ PageHeader: () => null }))
vi.mock('@/components/settings/DeleteAccountSection', () => ({ DeleteAccountSection: () => null }))

import ResetPage from './page'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)

it('names everything that emptying the clinic deletes, in the list and before confirming', () => {
  render(<ResetPage />, { wrapper: inSpanish })
  screen.getByText(/Costos fijos, aparatos y mobiliario, campañas, recetas y solicitudes de reserva/)
  fireEvent.click(screen.getByRole('button', { name: 'Vaciar esta clínica' }))
  const question = screen.getByRole('alertdialog').textContent
  for (const thing of ['costos fijos', 'aparatos y mobiliario', 'campañas', 'recetas', 'solicitudes de reserva', 'Clínica Norte']) {
    expect(question).toContain(thing)
  }
})
