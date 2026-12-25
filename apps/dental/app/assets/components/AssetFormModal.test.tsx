import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Asset } from '@/lib/types'
import { AssetFormModal } from './AssetFormModal'

// The real one opens a dialog with its own form, outside of this one in the page
vi.mock('@/components/ui/category-select', () => ({
  CategorySelect: ({ onValueChange }: { onValueChange: (value: string) => void }) => createPortal(
    <form data-testid="new-category" onSubmit={(event) => { event.preventDefault(); onValueChange('Rayos X') }} />,
    document.body
  ),
}))

const CHAIR = {
  id: 'chair', clinic_id: 'A', name: 'Sillón', category: 'Dental', purchase_price_cents: 9600050, depreciation_months: 60, purchase_date: '2026-01-15',
} as Asset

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

  it('says that the months of a new one are an example, and only there', () => {
    const { rerender } = render(<AssetFormModal open asset={null} onClose={vi.fn()} onSave={vi.fn()} />)
    expect((screen.getByLabelText(/formMonthsLabel/) as HTMLInputElement).value).toBe('36')
    screen.getByText('assets.formMonthsExample')
    rerender(<AssetFormModal open={false} asset={CHAIR} onClose={vi.fn()} onSave={vi.fn()} />)
    rerender(<AssetFormModal open asset={CHAIR} onClose={vi.fn()} onSave={vi.fn()} />)
    expect((screen.getByLabelText(/formMonthsLabel/) as HTMLInputElement).value).toBe('60')
    expect(screen.queryByText('assets.formMonthsExample')).toBeNull()
    screen.getByText('assets.formMonthsHelp')
  })

  it('sends only what the person changed, so a correction made from another device stays', async () => {
    const onSave = vi.fn(async () => true)
    render(<AssetFormModal open asset={CHAIR} onClose={vi.fn()} onSave={onSave} />)
    const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    const save = () => fireEvent.click(screen.getByRole('button', { name: /Update/ }))
    save()
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({}, expect.any(String)))

    type(/formMonthsLabel/, '72')
    await waitFor(() => expect((screen.getByRole('button', { name: /Update/ }) as HTMLButtonElement).disabled).toBe(false))
    save()
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({ depreciation_months: 72 }, expect.any(String)))
  })
})
