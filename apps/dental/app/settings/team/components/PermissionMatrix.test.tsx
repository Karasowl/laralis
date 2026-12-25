import type { ReactNode } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import type { PermissionMap } from '@/lib/permissions/types'
import messages from '@/messages/es.json'
import { PermissionMatrix } from './PermissionMatrix'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)
function show(overrides: PermissionMap | null = null) {
  const onChange = vi.fn()
  render(<PermissionMatrix baseRole="doctor" scope="clinic" overrides={overrides} onChange={onChange} />, { wrapper: inSpanish })
  const boxes = (resource: string) =>
    within(screen.getByRole('group', { name: resource })).getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)
  return { onChange, boxes }
}

describe('PermissionMatrix', () => {
  it('does not offer what nothing in the app depends on', () => {
    const { boxes } = show()
    // Lara asks for this one before she answers about the quotes
    expect(boxes('Cotizaciones')).toEqual(['Ver'])
    expect(boxes('Insumos')).toEqual(['Ver', 'Crear', 'Editar', 'Eliminar'])
    expect(boxes('Reportes financieros')).toEqual(['Ver'])
    expect(boxes('Contactos')).toEqual(['Ver'])
    // The others are complete
    expect(boxes('Pacientes')).toEqual(['Ver', 'Crear', 'Editar', 'Eliminar'])
    expect(boxes('Campañas')).toHaveLength(4)
  })

  it('has a name for every box', () => {
    const { container } = render(<PermissionMatrix baseRole={null} scope="clinic" overrides={null} onChange={vi.fn()} />, { wrapper: inSpanish })
    expect(container.textContent).not.toMatch(/permissions\.|undefined/)
  })

  it('keeps the hidden ones that were stored when another box changes and goes back', () => {
    const stored: PermissionMap = { 'quotes.edit': false, 'supplies.manage_stock': true }
    const { onChange } = show(stored)
    const seesExpenses = within(screen.getByRole('group', { name: 'Gastos' })).getAllByRole('checkbox')[0]
    fireEvent.click(seesExpenses)
    expect(onChange).toHaveBeenLastCalledWith({ ...stored, 'expenses.view': true })
  })
})
