import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BulkDiscountModal } from './BulkDiscountModal'
import { SingleDiscountModal } from './SingleDiscountModal'

vi.mock('next-intl', () => {
  const t = Object.assign(
    (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' '),
    { has: () => true }
  )
  return { useTranslations: () => t, useLocale: () => 'es' }
})

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

const cleaning = { id: 's1', name: 'Limpieza dental', price_cents: 65000, original_price_cents: 65000, discount_type: 'none', discount_value: 0, total_cost_cents: 19840 }
const filling = { id: 's2', name: 'Resina simple', price_cents: 80955, original_price_cents: 89950, discount_type: 'percentage', discount_value: 10, discount_reason: 'Verano', total_cost_cents: 33670 }
const extraction = { id: 's3', name: 'Extracción', price_cents: 105000, original_price_cents: 120000, discount_type: 'fixed', discount_value: 150, total_cost_cents: 28860 }

const field = (name: string) => screen.getByLabelText(new RegExp(`^fields\\.discount_${name}`)) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const text = () => screen.getByRole('dialog').textContent

function openSingle(service: typeof cleaning | typeof filling, saved = true) {
  const onApply = vi.fn(async () => saved)
  const onOpenChange = vi.fn()
  render(<SingleDiscountModal open onOpenChange={onOpenChange} service={service} onApply={onApply} />)
  return { onApply, onOpenChange }
}

describe('SingleDiscountModal', () => {
  it('previews to the cent the price that will be saved', () => {
    openSingle(filling)
    expect(field('type').value).toBe('percentage')
    expect(field('percentage').value).toBe('10')
    expect(text()).toContain('$899.50')
    expect(text()).toContain('$809.55')
    expect(text()).toContain('$89.95')
  })

  it('takes the keyboard from the page behind and keeps it when the menu that opened it asks for it back', async () => {
    const menu = document.body.appendChild(document.createElement('button'))
    menu.focus()
    openSingle(filling)
    const isInside = () => screen.getByRole('dialog').contains(document.activeElement)
    await waitFor(() => expect(isInside()).toBe(true))
    menu.focus()
    expect(isInside()).toBe(true)
    menu.remove()
  })

  it('saves decimals of any size and closes', async () => {
    const { onApply, onOpenChange } = openSingle(cleaning)
    type('type', 'fixed')
    type('amount', '155.5')
    type('reason', 'Vecino')
    press('apply_discount')
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onApply).toHaveBeenCalledWith({ type: 'fixed', value: 155.5, reason: 'Vecino' })
  })

  it('does not let the wheel of the mouse change the amount', () => {
    openSingle(filling)
    field('percentage').focus()
    fireEvent.wheel(field('percentage'))
    expect(document.activeElement).not.toBe(field('percentage'))
  })

  it('stays open with everything typed when it could not be saved', async () => {
    const { onApply, onOpenChange } = openSingle(cleaning, false)
    type('type', 'percentage')
    type('percentage', '12.5')
    type('reason', 'Vecino')
    press('apply_discount')
    await waitFor(() => expect(onApply).toHaveBeenCalled())
    await waitFor(() => expect((screen.getByRole('button', { name: 'apply_discount' }) as HTMLButtonElement).disabled).toBe(false))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect([field('percentage').value, field('reason').value]).toEqual(['12.5', 'Vecino'])
  })

  it.each([
    ['fixed', 'amount', '', 'services.errors.discount_amount'],
    ['percentage', 'percentage', '150', 'services.errors.discount_percentage'],
    ['fixed', 'amount', '650.01', 'services.errors.discount_over_price'],
  ])('explains next to the field what is wrong with %s "%s%s"', async (kind, name, value, message) => {
    const { onApply } = openSingle(cleaning)
    type('type', kind)
    type(name, value)
    press('apply_discount')
    expect((await screen.findByText(message)).id).toBe(field(name).getAttribute('aria-describedby'))
    expect(field(name).getAttribute('aria-invalid')).toBe('true')
    expect(text()).not.toContain('NaN')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('explains next to the reason that it is too long', async () => {
    const { onApply } = openSingle(cleaning)
    type('type', 'percentage')
    type('percentage', '10')
    type('reason', 'a'.repeat(501))
    press('apply_discount')
    expect((await screen.findByText('services.errors.reason_long')).id).toBe(field('reason').getAttribute('aria-describedby'))
    expect(onApply).not.toHaveBeenCalled()
  })

  it('removes the discount even when the amount was left empty', async () => {
    const { onApply } = openSingle(filling)
    type('percentage', '')
    type('type', 'none')
    press('remove_discount')
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ type: 'none', value: 0, reason: undefined }))
  })

  it('asks for a kind of discount when there is none to remove', async () => {
    const { onApply } = openSingle(cleaning)
    press('apply_discount')
    expect(await screen.findByText('services.errors.discount_type')).not.toBeNull()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('warns before leaving the service free or below its cost', () => {
    openSingle(filling)
    expect(text()).not.toContain('margin_warning')
    type('percentage', '70')
    expect(text()).toContain('margin_warning')
    type('percentage', '100')
    expect(text()).toContain('discount_free $0.00')
    expect(text()).not.toContain('margin_warning')
  })
})

describe('BulkDiscountModal', () => {
  const all = [cleaning, filling, extraction]
  const show = (props: Partial<React.ComponentProps<typeof BulkDiscountModal>> = {}) => {
    const onApply = vi.fn(async () => true)
    const modal = (extra = {}) => <BulkDiscountModal open onOpenChange={vi.fn()} services={all} onApply={onApply} {...props} {...extra} />
    const { rerender } = render(modal())
    return { onApply, again: (extra: object) => rerender(modal(extra)) }
  }

  it('opens ready to put a discount, and does not take any off with the first tap', async () => {
    const { onApply } = show()
    expect(field('type').value).toBe('percentage')
    expect(field('percentage').value).toBe('')
    press('apply_bulk_discount')
    expect(await screen.findByText('services.errors.discount_amount')).not.toBeNull()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('leaves out the discounts put by hand, so a promotion never raises a price', () => {
    show()
    expect(text()).toContain('bulk_discount_changes 1')
    expect(text()).toContain('bulk_discount_keeps 2')
    expect(text()).not.toContain('bulk_discount_replaces')
    type('percentage', '10')
    // Only the cleaning: the extraction of $1,200 keeps its $150 off and is still $1,050
    expect(text()).toContain('bulk_discount_example $650.00 $585.00')
    expect(text()).toContain('bulk_discount_how_to_remove')
  })

  it('replaces the discount that it had put before in all of them', () => {
    show({ services: [cleaning, { ...filling, discount_is_general: true }, extraction] })
    expect(text()).toContain('bulk_discount_changes 2')
    expect(text()).toContain('bulk_discount_replaces 1')
    expect(text()).toContain('bulk_discount_keeps 1')
    type('percentage', '15')
    expect(text()).toContain('bulk_discount_example $650.00 $552.50')
  })

  it('tells how many services end up free and which ones below their cost', () => {
    show({ services: [cleaning, { ...filling, discount_type: 'none', discount_value: 0, price_cents: 89950 }, extraction] })
    type('type', 'fixed')
    type('amount', '700')
    expect(text()).toContain('bulk_discount_free 1 $0.00')
    expect(text()).toContain('bulk_discount_below_cost 1 Resina simple 0')
  })

  it('names only the first ones when many end up below their cost', () => {
    const many = ['Corona', 'Puente', 'Carilla', 'Férula', 'Guarda'].map((name) => ({ ...cleaning, id: name, name, total_cost_cents: 60000 }))
    show({ services: many })
    type('percentage', '20')
    expect(text()).toContain('bulk_discount_below_cost 5 Corona, Puente, Carilla 2')
  })

  it('explains that there is nothing to change when every service has its own discount', async () => {
    const { onApply } = show({ services: [filling, extraction] })
    expect(text()).toContain('bulk_discount_all_own_description')
    type('percentage', '10')
    expect(text()).not.toContain('bulk_discount_preview')
    press('apply_bulk_discount')
    expect(await screen.findByText('services.errors.discount_all_own')).not.toBeNull()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('takes off the ones there are only when somebody chooses it', async () => {
    const { onApply } = show()
    type('type', 'none')
    expect(text()).toContain('bulk_discount_removes 2')
    press('remove_discount')
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ type: 'none', value: 0, reason: undefined }))
  })

  it('does nothing when there is no discount to remove', async () => {
    const { onApply } = show({ services: [cleaning] })
    type('type', 'none')
    press('apply_bulk_discount')
    expect(await screen.findByText('services.errors.discount_type')).not.toBeNull()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('forgets what was typed and cancelled', () => {
    const { again } = show()
    type('type', 'fixed')
    type('amount', '700')
    again({ open: false })
    again({ open: true })
    expect(field('type').value).toBe('percentage')
    expect(field('percentage').value).toBe('')
  })
})
