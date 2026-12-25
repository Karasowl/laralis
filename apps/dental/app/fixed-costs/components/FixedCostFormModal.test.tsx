import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FixedCostFormModal } from './FixedCostFormModal'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key), { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})

const selector = vi.hoisted(() => ({ reading: false }))

// The real one opens a dialog with its own form, outside of this one in the page
vi.mock('@/components/ui/category-select', () => ({
  CategorySelect: ({ onValueChange }: { onValueChange: (value: string) => void }) => (
    <>
      {!selector.reading && <button type="button">selector</button>}
      {createPortal(
        <form data-testid="new-category" onSubmit={(event) => { event.preventDefault(); onValueChange('Limpieza') }} />,
        document.body
      )}
    </>
  ),
}))

const RENT = { id: 'c1', clinic_id: 'A', category: 'rent', concept: 'Renta', amount_cents: 1850050, created_at: '', updated_at: '' }

beforeEach(() => {
  selector.reading = false
  // The browser of the tests does not have it
  Element.prototype.scrollIntoView = vi.fn()
})

describe('FixedCostFormModal', () => {
  it('does not store the cost when the person only creates a category from it', async () => {
    const onSave = vi.fn(async () => true)
    render(<FixedCostFormModal open cost={RENT} nameOf={(category) => category} onClose={vi.fn()} onSave={onSave} />)
    await act(async () => { fireEvent.submit(screen.getByTestId('new-category')) })
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /save/ }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      // Only what changed, so a correction made from another device stays
      { category: 'Limpieza' },
      expect.any(String)
    )
  })

  it('says since when the amount applies and what the months before keep', async () => {
    const onSave = vi.fn(async () => true)
    render(<FixedCostFormModal open cost={RENT} nameOf={(category) => category} onClose={vi.fn()} onSave={onSave} />)
    const month = () => screen.getByRole('combobox', { name: 'label' }).textContent
    const amount = (value: string) => fireEvent.change(screen.getByLabelText(/amount/), { target: { value } })
    expect(month()).toBe('always')
    screen.getByText('everyMonth')

    amount('20000')
    expect(month()).toMatch(/ de 20\d\d$/)
    screen.getByText('keepsBefore {"amount":"$18,500.50"}')
    amount('18500.50')
    expect(month()).toBe('always')

    amount('20000')
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'label' }), { key: 'Enter' })
    const options = await screen.findAllByRole('option')
    // This month and the two years before, none to come
    expect(options).toHaveLength(26)
    fireEvent.keyDown(options[0], { key: 'Enter' })
    await waitFor(() => screen.getByText('everyMonth'))

    fireEvent.click(screen.getByRole('button', { name: /save/ }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(
      { amount_cents: 2000000, frequency: 'monthly', effective_from: null }, expect.any(String)
    ))
  })

  it('says what an amount that is not paid every month counts for', () => {
    const yearly = { ...RENT, concept: 'Seguro', amount_cents: 100000, frequency: 'yearly' as const, payment_cents: 1200000 }
    const { rerender } = render(<FixedCostFormModal open cost={yearly} nameOf={String} onClose={vi.fn()} onSave={vi.fn()} />)
    expect((screen.getByLabelText(/amount/) as HTMLInputElement).value).toBe('12000')
    screen.getByText('fixedCosts.countsAs {"amount":"$1,000.00"}')
    screen.getByText('fixedCosts.formHelp')

    fireEvent.change(screen.getByLabelText(/amount/), { target: { value: '' } })
    expect(screen.queryByText(/countsAs/)).toBeNull()

    // With a payment of every month it would only repeat the amount
    rerender(<FixedCostFormModal open={false} cost={RENT} nameOf={String} onClose={vi.fn()} onSave={vi.fn()} />)
    rerender(<FixedCostFormModal open cost={RENT} nameOf={String} onClose={vi.fn()} onSave={vi.fn()} />)
    expect(screen.queryByText(/countsAs/)).toBeNull()
  })

  // The keyboard of a phone leaves room for one field, and the message of this one stayed above it
  it.each([
    ['its button', false, () => screen.getByRole('button', { name: 'selector' })],
    ['the whole field while its list is read', true, () => screen.getByRole('group', { name: /category/ })],
  ])('goes to the category that is missing: %s', async (_where, reading, field) => {
    selector.reading = reading
    const onSave = vi.fn(async () => true)
    render(<FixedCostFormModal open cost={null} nameOf={(category) => category} onClose={vi.fn()} onSave={onSave} />)
    fireEvent.change(screen.getByLabelText(/concept/), { target: { value: 'Renta' } })
    fireEvent.change(screen.getByLabelText(/amount/), { target: { value: '899' } })
    fireEvent.click(screen.getByRole('button', { name: /save/ }))

    expect(await screen.findByText('fixedCosts.validation.category')).not.toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(field()))
    expect(onSave).not.toHaveBeenCalled()
  })
})
