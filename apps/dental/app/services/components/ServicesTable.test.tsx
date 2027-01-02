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

const search = (text: string) => fireEvent.change(screen.getByPlaceholderText('search_services'), { target: { value: text } })

const names = () =>
  ['Extracción', 'Limpieza dental'].filter((name) => screen.queryByText(name) !== null)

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
    expect(await breakdown(/198\.40/)).toContain('fixedPerMinute: $4.24 x minutesCount')
  })

  it('names each amount for what it is, because the price is not the profit that its breakdown explains', () => {
    show()
    expect(screen.getByRole('button', { name: /1,050\.00/ }).getAttribute('aria-label')).toBe('price_label: $1,050.00')
    expect(screen.getByRole('button', { name: /288\.60/ }).getAttribute('aria-label')).toBe('base_cost: $288.60')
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
    expect(text).toContain('suggested_price_for_margin')
  })

  it('finds services by family and offers archiving or reactivation to editors', () => {
    const onToggleArchive = vi.fn()
    const { again } = show({ onToggleArchive, services: [{ ...cleaning, family_name: 'Prevención' }, extraction] })
    search('prevencion')
    expect(names()).toEqual(['Limpieza dental'])
    expect(menuOf(cleaning.name)).toContain('archive')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ services: [{ ...cleaning, family_name: 'Prevención', is_active: false }] })
    expect(menuOf(cleaning.name)).toContain('restore')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ canEdit: false })
    expect(menuOf(cleaning.name)).toEqual(['delete'])
  })

  it('offers in the menu only what the role can do', () => {
    const { again } = show()
    expect(menuOf('Extracción')).toEqual(['manage_supplies', 'apply_discount', 'edit', 'delete'])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ canDelete: false })
    expect(menuOf('Extracción')).toEqual(['manage_supplies', 'apply_discount', 'edit'])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    again({ canSetPrices: false })
    expect(menuOf('Extracción')).toEqual(['manage_supplies', 'edit', 'delete'])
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

  it('finds a service typed without accents, or by its category', () => {
    show()
    search('extraccion')
    expect(names()).toEqual(['Extracción'])
    search('otros')
    expect(names()).toEqual(['Extracción', 'Limpieza dental'])
  })

  it('says that nothing was found, not that there are no services', () => {
    show()
    search('ortodoncia')
    // The shared table is changing to its own text, which says the same
    expect(screen.getByText(/^no_?results$/i)).not.toBeNull()
    expect(screen.queryByText('no_services')).toBeNull()
  })

  it('offers each category once, whatever each service keeps of it', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'filters.category' }))
    const options = Array.from(screen.getByRole('dialog').querySelectorAll('button'), (option) => option.textContent)
    expect(options).toEqual(['Otros'])
    fireEvent.click(screen.getByRole('button', { name: 'Otros' }))
    expect(names()).toEqual(['Extracción', 'Limpieza dental'])
  })

  it('filters by price with cents and by discount', async () => {
    show({ services: [{ ...cleaning, price_cents: 1999 }, extraction] })
    fireEvent.click(screen.getByRole('button', { name: 'filters.priceRange' }))
    fireEvent.change(screen.getByPlaceholderText('∞'), { target: { value: '19.99' } })
    // The filter may rest while the person types
    await waitFor(() => expect(names()).toEqual(['Limpieza dental']))
    expect(screen.getByText(/\$0 - \$19\.99$/)).not.toBeNull()
    fireEvent.change(screen.getByPlaceholderText('∞'), { target: { value: '' } })
    await waitFor(() => expect(names()).toEqual(['Extracción', 'Limpieza dental']))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    // The filter goes before the table, whose header may be a button with the same name
    fireEvent.click(screen.getAllByRole('button', { name: 'discount' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'filters.hasDiscount' }))
    expect(names()).toEqual(['Extracción'])
  })
})

it('leaves the keyboard in the search of the phone when it is cleared, to type another one', () => {
  screenIs('phone')
  show()
  search('extraccion')
  fireEvent.click(screen.getByRole('button', { name: 'clear' }))
  expect(names()).toEqual(['Extracción', 'Limpieza dental'])
  expect(document.activeElement).toBe(screen.getByPlaceholderText('search_services'))
})

describe('order of the ServicesTable', () => {
  const firstColumn = () => Array.from(document.querySelectorAll('tbody tr td:nth-child(2)'), (cell) => cell.textContent)
  const sortBy = (name: string) => {
    const header = screen.getByRole('columnheader', { name })
    fireEvent.click(header.querySelector('button') ?? header)
  }

  it('sorts names as a person would, and discounts by what they take off', () => {
    screenIs('desktop')
    const filling = { ...cleaning, id: 's3', name: 'Resina', price_cents: 58500, discount_type: 'percentage', discount_value: 10 }
    show({ services: [filling, { ...cleaning, name: 'Óxido nitroso' }, { ...extraction, name: 'extracción' }] })

    sortBy('name')
    expect(firstColumn()).toEqual(['extracción', 'Óxido nitroso', 'Resina'])

    // 10% of 650 pesos is less than 150 pesos
    sortBy('discount')
    expect(firstColumn()).toEqual(['Óxido nitroso', 'Resina', 'extracción'])
  })
})
