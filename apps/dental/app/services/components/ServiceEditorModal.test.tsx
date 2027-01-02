import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  it('offers the existing families and sends only the new family, even without price permission', async () => {
    const { type, save, field, onSave } = open({ service, families: ['Resina'], canSetPrices: false })
    expect(field('familyLabel').list?.options[0].value).toBe('Resina')
    type('familyLabel', '  Resina   dental ')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ family_name: 'Resina dental' }, expect.any(String)))
  })

  it('allows removing a family without changing the service', async () => {
    const { type, save, field, onSave } = open({ service: { ...service, family_name: 'Resina' } })
    expect(field('familyLabel').value).toBe('Resina')
    type('familyLabel', '')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ family_name: null }, expect.any(String)))
  })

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
    expect(screen.getByText(/^loss_if_charged/)).toBeTruthy()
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
    expect(screen.getByRole('dialog').textContent).toContain('fixedPerMinute: - x minutesCount')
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

describe('when somebody else changed the recipe while its window was open', () => {
  const opened = [{ supply_id: 'guantes', qty: 2 }]
  const cleaning = { ...service, clinic_id: 'centro', service_supplies: opened }
  // The assistant added the anesthetic from the phone, and that supply is not in the list of the clinic yet
  const now = [...opened, { supply_id: 'anestesia', qty: 1, supplies: { id: 'anestesia', name: 'Anestesia', price_cents: 115000, portions: 50 } }]
  const answers = (supplies: object[]) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { id: 's1', supplies } }))))
  const threeGloves = () => fireEvent.change(screen.getAllByRole('spinbutton', { name: 'wizard.quantity_of' })[0], { target: { value: '3' } })
  const press = () => fireEvent.click(screen.getAllByRole('button', { name: 'save' })[0])

  afterEach(() => vi.unstubAllGlobals())

  it('shows the new recipe with what was typed here, and saves it when asked again', async () => {
    answers(now)
    const onSave = vi.fn(async () => true).mockResolvedValueOnce(false)
    const onClose = vi.fn()
    render(<RecipeModal service={cleaning} clinicSupplies={clinicSupplies} onClose={onClose} onSave={onSave} />)
    await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true))
    threeGloves()
    press()
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('recipe_changed.added')
    expect(document.activeElement).toBe(notice)
    expect(fetch).toHaveBeenCalledWith('/api/services/s1?clinicId=centro', expect.anything())
    expect(onSave).toHaveBeenCalledWith({ supplies: [{ supply_id: 'guantes', qty: 3 }], recipe_before: opened }, undefined)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getAllByRole('spinbutton', { name: 'wizard.quantity_of' }).map((input) => (input as HTMLInputElement).value)).toEqual(['3', '1'])
    expect(screen.getAllByRole('combobox').at(-1)?.textContent).toContain('Anestesia')

    press()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSave).toHaveBeenLastCalledWith({
      supplies: [{ supply_id: 'guantes', qty: 3 }, { supply_id: 'anestesia', qty: 1 }],
      recipe_before: [...opened, { supply_id: 'anestesia', qty: 1 }],
    }, undefined)
  })

  it('does the same in the window with the rest of the service', async () => {
    answers(now)
    const onSave = vi.fn(async () => true).mockResolvedValueOnce(false)
    const { onClose, save } = open({ service: cleaning, onSave })
    threeGloves()
    save()
    expect((await screen.findByRole('alert')).textContent).toContain('recipe_changed.added')
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSave).toHaveBeenLastCalledWith({
      supplies: [{ supply_id: 'guantes', qty: 3 }, { supply_id: 'anestesia', qty: 1 }],
      recipe_before: [...opened, { supply_id: 'anestesia', qty: 1 }],
    }, expect.any(String))
  })

  it('says nothing about the recipe when what failed was something else', async () => {
    answers(opened)
    const onSave = vi.fn(async () => false)
    render(<RecipeModal service={cleaning} clinicSupplies={clinicSupplies} onClose={vi.fn()} onSave={onSave} />)
    threeGloves()
    press()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await waitFor(() => expect((screen.getAllByRole('button', { name: 'save' })[0] as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByRole('spinbutton', { name: 'wizard.quantity_of' }) as HTMLInputElement).value).toBe('3')
  })
})

describe('RecipeModal', () => {
  it('takes the keyboard into the window too', async () => {
    render(<RecipeModal service={service} clinicSupplies={clinicSupplies} onClose={vi.fn()} onSave={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true))
  })
})
