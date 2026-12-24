import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RecipeModal } from './RecipeModal'
import { ServiceEditorModal } from './ServiceEditorModal'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})
vi.mock('@/components/ui/category-select', () => ({
  CategorySelect: ({ value }: { value: string }) => <output data-testid="category">{value}</output>,
}))

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

const supplies = [
  { id: 'guantes', name: 'Guantes', price_cents: 19000, portions: 100, cost_per_portion_cents: 190 },
  { id: 'resina', name: 'Resina', price_cents: 65000, portions: 20, cost_per_portion_cents: 3250 },
]
const clinicSupplies = { supplies, loading: false, loadFailed: false, retry: vi.fn() }
const notRead = { ...clinicSupplies, supplies: [], loadFailed: true }
const categories = [{ id: 'c1', code: 'otros', name: 'Otros', display_name: 'Otros' }]
const service = {
  id: 's1',
  name: 'Resina simple',
  category: 'otros',
  est_minutes: 60,
  description: 'Una cara',
  original_price_cents: 89950,
  price_cents: 80955,
  discount_type: 'percentage' as const,
  discount_value: 10,
  service_supplies: [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'resina', qty: 1 }],
}

function open(props: Partial<React.ComponentProps<typeof ServiceEditorModal>> = {}) {
  const onSave = vi.fn(async () => true)
  const onClose = vi.fn()
  render(
    <ServiceEditorModal
      service={null}
      clinicSupplies={clinicSupplies}
      categories={categories}
      costPerMinuteCents={424}
      canSetPrices
      onClose={onClose}
      onSave={onSave}
      {...props}
    />
  )
  const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement
  return {
    onSave,
    onClose,
    field,
    type: (label: string | RegExp, value: string) => fireEvent.change(field(label), { target: { value } }),
    save: () => fireEvent.click(screen.getAllByRole('button', { name: 'save' })[0]),
  }
}

describe('ServiceEditorModal', () => {
  it('sends nothing that was not touched, so the discount and the recipe stay', async () => {
    const { onSave, onClose, field, save } = open({ service })
    expect(field('price_before_discount').value).toBe('899.50')
    expect(screen.getByTestId('category').textContent).toBe('Otros')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({}, expect.any(String)))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('takes the keyboard into the window, because the shared one leaves it on the list behind', async () => {
    open({ service })
    await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true))
  })

  it('works out the price from the markup and the markup from the price, on each key', () => {
    const { field, type } = open()
    // 127.20 of cost x 1.4 = 178.08, to the nearest 50 pesos
    expect(field('fields.margin_pct').value).toBe('40')
    expect(field('target_price').value).toBe('200.00')
    // 254.40 x 1.4 = 356.16
    type(/fields\.duration/, '60')
    expect(field('target_price').value).toBe('350.00')
    type('fields.margin_pct', '60')
    expect(field('target_price').value).toBe('400.00')
    type('target_price', '508.80')
    expect(field('fields.margin_pct').value).toBe('100')
    type('target_price', '200')
    expect(field('fields.margin_pct').value).toBe('-21.4')
    expect(screen.getByText('margin_warning')).toBeTruthy()
    // The price that was typed stays, whatever the cost does
    type(/fields\.duration/, '30')
    expect(field('target_price').value).toBe('200')
  })

  it('stores the numbers that are on the screen', async () => {
    const { onSave, type, save } = open()
    type(/fields\.name/, 'Corona')
    type('fields.margin_pct', '50')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      name: 'Corona', category: 'otros', est_minutes: 30, description: null, margin_pct: 50, original_price_cents: 20000, supplies: [],
    }, expect.any(String)))
  })

  it('says what is wrong and saves nothing', async () => {
    const { onSave, type, save } = open()
    type(/fields\.duration/, '')
    save()
    await waitFor(() => expect(screen.getByText('services.errors.name')).toBeTruthy())
    expect(screen.getByText('services.errors.minutes')).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('asks for the price when it cannot be worked out, and does not show a cost of zero as if it were true', async () => {
    const { onSave, field, type, save } = open({ costPerMinuteCents: null })
    expect(field('fields.base_price_auto').value).toBe('-')
    expect(screen.getByRole('dialog').textContent).toContain('fixedPerMinute: - x 30')
    expect(screen.getByText('cost_unknown cost_unknown_price')).toBeTruthy()
    type(/fields\.name/, 'Corona')
    save()
    await waitFor(() => expect(screen.getByText('services.errors.price_missing')).toBeTruthy())
    expect(onSave).not.toHaveBeenCalled()
    type('target_price', '300')
    expect(field('fields.margin_pct').value).toBe('')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      name: 'Corona', category: 'otros', est_minutes: 30, description: null, original_price_cents: 30000, supplies: [],
    }, expect.any(String)))
  })

  it('does not save a price below its discount in pesos, and says it with the words of the discount window', async () => {
    const extraction = { ...service, original_price_cents: 120000, price_cents: 105000, discount_type: 'fixed' as const, discount_value: 150 }
    const { onSave, type, save } = open({ service: extraction })
    type('price_before_discount', '100')
    save()
    await screen.findByText('services.errors.discount_over_price')
    expect(onSave).not.toHaveBeenCalled()

    type('price_before_discount', '150')
    expect(screen.queryByText('services.errors.discount_over_price')).toBeNull()
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ original_price_cents: 15000 }), expect.any(String)))
  })

  it('still changes the name of a service that was stored with a price below its discount', async () => {
    const free = { ...service, original_price_cents: 10000, price_cents: 0, discount_type: 'fixed' as const, discount_value: 150 }
    const { onSave, type, save } = open({ service: free })
    type(/fields\.name/, 'Extracción simple')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Extracción simple' }, expect.any(String)))
  })

  it('stays open with what was typed when it could not be saved', async () => {
    const onSave = vi.fn(async () => false)
    const { onClose, field, type, save } = open({ service, onSave })
    type(/fields\.name/, 'Resina compuesta')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onClose).not.toHaveBeenCalled()
    expect(field(/fields\.name/).value).toBe('Resina compuesta')
  })

  it('repeats its id when the same is saved again, so a lost answer does not end in a repeated name', async () => {
    const onSave = vi.fn<(payload: object, newId?: string) => Promise<boolean>>(async () => false)
    const { type, save } = open({ onSave })
    type(/fields\.name/, 'Corona')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((screen.getAllByRole('button', { name: 'save' })[0] as HTMLButtonElement).disabled).toBe(false))
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    const [first, second] = onSave.mock.calls.map(([, id]) => id)
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
  })
})

describe('ServiceEditorModal for somebody who cannot set prices', () => {
  it('shows the price and the markup without letting them move, says why, and saves the rest', async () => {
    const { onSave, field, type, save } = open({ service, canSetPrices: false })
    expect(field('price_before_discount').value).toBe('899.50')
    expect(field('price_before_discount').readOnly).toBe(true)
    expect(field('fields.margin_pct').readOnly).toBe(true)
    expect(screen.getByText('errors.price_permission')).toBeTruthy()
    // The keyboard still gets to them, so the screen reader says the price too
    expect(field('price_before_discount').disabled).toBe(false)
    type(/fields\.name/, 'Resina compuesta')
    type(/fields\.duration/, '90')
    expect(field('price_before_discount').value).toBe('899.50')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Resina compuesta', est_minutes: 90 }, expect.any(String)))
  })

  it('shows the proposed price of a new service and leaves it to the API', async () => {
    const { onSave, field, type, save } = open({ canSetPrices: false })
    type(/fields\.name/, 'Corona')
    type(/fields\.duration/, '60')
    expect(field('target_price').value).toBe('350.00')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      name: 'Corona', category: 'otros', est_minutes: 60, description: null, supplies: [],
    }, expect.any(String)))
  })

  it('does not ask for a price that they cannot type when the cost is not known', async () => {
    const { onSave, type, save } = open({ canSetPrices: false, costPerMinuteCents: null })
    expect(screen.getByText('cost_unknown')).toBeTruthy()
    type(/fields\.name/, 'Corona')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
  })
})

describe('both windows of a recipe', () => {
  const shared = { clinicSupplies: notRead, onClose: vi.fn(), onSave: vi.fn() }

  it.each([
    ['ServiceEditorModal', <ServiceEditorModal key="editor" {...shared} service={null} categories={categories} costPerMinuteCents={424} canSetPrices />],
    ['RecipeModal', <RecipeModal key="recipe" {...shared} service={service} />],
  ])('%s says that the supplies could not be read, also when adding several', (_name, view) => {
    render(view)
    expect(screen.getByRole('alert').textContent).toContain('wizard.supplies_error')
    fireEvent.click(screen.getByRole('button', { name: 'add_multiple_supplies_button' }))
    expect(screen.getByRole('dialog', { name: 'add_multiple_supplies' }).textContent).toContain('wizard.supplies_error')
    expect(screen.queryByText('noSuppliesAvailable')).toBeNull()
  })
})

describe('RecipeModal', () => {
  it('takes the keyboard into the window too', async () => {
    render(<RecipeModal service={service} clinicSupplies={clinicSupplies} onClose={vi.fn()} onSave={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true))
  })
})
