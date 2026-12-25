import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CrudPageLayout } from './crud-page-layout'

vi.mock('@/components/layouts/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const columns = [
  { key: 'name', label: 'Insumo' },
  { key: 'price', label: 'Precio' },
  { key: 'stock', label: 'Existencia' },
]

function useScreen(phone: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width') ? !phone : phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia
}

describe('CrudPageLayout', () => {
  const original = window.matchMedia
  afterEach(() => {
    window.matchMedia = original
  })

  it.each([['a phone', true], ['a laptop', false]])('lets the person edit and delete on %s', (_name, phone) => {
    useScreen(phone)
    render(
      <CrudPageLayout
        title="Insumos"
        items={[{ id: '1', name: 'Resina', price: 120, stock: 4 }]}
        loading={false}
        columns={columns}
        mobileColumns={[columns[0], columns[1]]}
        onEdit={() => {}}
        onDelete={() => {}}
      />
    )

    expect(screen.getAllByRole('button', { name: 'actions' })).toHaveLength(1)
  })

  it('lets the person add while the list is still loading', () => {
    useScreen(false)
    render(<CrudPageLayout title="Insumos" items={[]} loading columns={columns} onAdd={() => {}} addButtonLabel="Agregar" />)

    expect(screen.getByRole('button', { name: 'Agregar' })).toBeTruthy()
  })
})
