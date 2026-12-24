import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { describe, expect, it, vi } from 'vitest'
import { FixedCostFormModal } from './FixedCostFormModal'

// The real one opens a dialog with its own form, outside of this one in the page
vi.mock('@/components/ui/category-select', () => ({
  CategorySelect: ({ onValueChange }: { onValueChange: (value: string) => void }) => createPortal(
    <form data-testid="new-category" onSubmit={(event) => { event.preventDefault(); onValueChange('Limpieza') }} />,
    document.body
  ),
}))

const RENT = { id: 'c1', clinic_id: 'A', category: 'rent', concept: 'Renta', amount_cents: 1850050, created_at: '', updated_at: '' }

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
})
