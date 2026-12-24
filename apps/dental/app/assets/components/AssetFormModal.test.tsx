import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { describe, expect, it, vi } from 'vitest'
import { AssetFormModal } from './AssetFormModal'

// The real one opens a dialog with its own form, outside of this one in the page
vi.mock('@/components/ui/category-select', () => ({
  CategorySelect: ({ onValueChange }: { onValueChange: (value: string) => void }) => createPortal(
    <form data-testid="new-category" onSubmit={(event) => { event.preventDefault(); onValueChange('Rayos X') }} />,
    document.body
  ),
}))

function open() {
  const onSave = vi.fn(async () => true)
  render(<AssetFormModal open asset={null} onClose={vi.fn()} onSave={onSave} />)
  const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  type(/formNameLabel/, 'Sensor')
  type(/formPriceLabel/, '1200.50')
  type(/formMonthsLabel/, '24')
  return { onSave, save: () => fireEvent.click(screen.getByRole('button', { name: /save/ })) }
}

describe('AssetFormModal', () => {
  it('does not store the asset when the person only creates a category from it', async () => {
    const { onSave, save } = open()
    await act(async () => { fireEvent.submit(screen.getByTestId('new-category')) })
    expect(onSave).not.toHaveBeenCalled()

    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Sensor', category: 'Rayos X', purchase_price_pesos: 1200.5, depreciation_months: 24 }),
      expect.any(String)
    )
  })
})
