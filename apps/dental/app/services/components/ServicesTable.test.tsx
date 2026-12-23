import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServicesTable } from './ServicesTable'

const categories = [{ id: 'c1', code: 'otros', name: 'otros', display_name: 'Otros' }]
const cleaning = {
  id: 's1',
  name: 'Limpieza dental',
  category: 'Otros',
  est_minutes: 45,
  margin_pct: 60,
  original_price_cents: 65000,
  price_cents: 65000,
  discount_type: 'none',
  discount_value: 0,
  fixed_cost_cents: 19080,
  variable_cost_cents: 760,
  total_cost_cents: 19840,
}
const extraction = {
  id: 's2',
  name: 'Extracción',
  category: 'otros',
  est_minutes: 50,
  margin_pct: 70,
  original_price_cents: 120000,
  price_cents: 105000,
  discount_type: 'fixed',
  discount_value: 150,
  fixed_cost_cents: 21200,
  variable_cost_cents: 7660,
  total_cost_cents: 28860,
}

const screenIs = (size: 'phone' | 'desktop') => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: size === 'phone',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
}

function show(props: Partial<React.ComponentProps<typeof ServicesTable>> = {}) {
  const handlers = { onManageSupplies: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onApplyDiscount: vi.fn() }
  const table = (extra: typeof props = {}) => (
    <ServicesTable services={[cleaning, extraction]} loading={false} categories={categories} {...handlers} {...props} {...extra} />
  )
  const view = render(table())
  return { ...handlers, again: (extra?: typeof props) => view.rerender(table(extra)) }
}

const menuOf = (name: string) => {
  fireEvent.keyDown(screen.getByRole('button', { name: `actions: ${name}` }), { key: 'Enter' })
  return screen.getAllByRole('menuitem').map((item) => item.textContent)
}

const breakdown = async (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }))
  return (await screen.findByRole('dialog')).textContent
}

describe.each(['phone', 'desktop'] as const)('ServicesTable on a %s', (size) => {
  beforeEach(() => screenIs(size))

  it('crosses out the stored price before the discount, not one worked out from the cost', async () => {
    show()
    expect(screen.getByText('$1,200.00').className).toContain('line-through')
    expect(await breakdown(/1,050\.00/)).toContain('$1,200.00')
  })

  it('keeps the breakdown open when the list refreshes by itself', async () => {
    const { again } = show()
    await breakdown(/198\.40/)
    again({ services: [{ ...cleaning }, { ...extraction }] })
    expect(screen.queryByRole('dialog')).not.toBeNull()
  })

  it('takes the cost per minute from the service, which every role can read', async () => {
    show()
    expect(await breakdown(/198\.40/)).toContain('45 minutes x $4.24/min')
  })

  it('says nothing about a markup that nobody configured', async () => {
    show({ services: [{ ...cleaning, margin_pct: null, price_cents: 10000 }] })
    const text = await breakdown(/100\.00/)
    expect(text).toContain('margin_warning')
    expect(text).not.toContain('configured_margin')
    expect(text).not.toContain('suggested_price_for_margin')
  })

  it('keeps a configured markup of zero', async () => {
    show({ services: [{ ...cleaning, margin_pct: 0, price_cents: 10000 }] })
    const text = await breakdown(/100\.00/)
    expect(text).toContain('configured_margin:0%')
    expect(text).toContain('suggested_price_for_margin: $198.40')
  })

  it('offers in the menu only what the role can do', () => {
    const { again } = show()
    expect(menuOf('Extracción')).toEqual(['manage_supplies', 'apply_discount', 'edit', 'delete'])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ canDelete: false })
    expect(menuOf('Extracción')).toEqual(['manage_supplies', 'apply_discount', 'edit'])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ canEdit: false })
    expect(menuOf('Extracción')).toEqual(['delete'])
  })

  it('has no menu for a role that can only look', () => {
    show({ canEdit: false, canDelete: false })
    expect(screen.getByText('Extracción')).not.toBeNull()
    expect(document.querySelector('[aria-haspopup=menu]')).toBeNull()
    expect(screen.queryByText('actions')).toBeNull()
  })

  it('opens each action for its own service', async () => {
    const { onApplyDiscount } = show()
    menuOf('Extracción')
    fireEvent.click(screen.getByRole('menuitem', { name: 'apply_discount' }))
    await waitFor(() => expect(onApplyDiscount).toHaveBeenCalledWith(extraction))
  })
})
