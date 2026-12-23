import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PaymentDialog } from './PaymentDialog'

const treatment = {
  id: 'treatment-1',
  price_cents: 10000,
  amount_paid_cents: 7500,
  pending_balance_cents: 2500,
}

describe('PaymentDialog', () => {
  it('opens with the full outstanding balance ready to confirm', async () => {
    render(
      <PaymentDialog
        open
        onOpenChange={vi.fn()}
        treatment={treatment}
        onSubmit={vi.fn(async () => ({ ok: true }))}
      />
    )

    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    await waitFor(() => expect(amountInput.value).toBe('25'))
    const submitButton = screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(false)
  })

  it('stays open with the amount typed when the payment is not saved', async () => {
    const onOpenChange = vi.fn()
    const onSubmit = vi.fn(async () => ({ ok: false }))
    render(<PaymentDialog open onOpenChange={onOpenChange} treatment={treatment} onSubmit={onSubmit} />)

    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '10.10' } })
    fireEvent.submit(amountInput)

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('treatment-1', 1010))
    await waitFor(() => expect((screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement).disabled).toBe(false))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(amountInput.value).toBe('10.10')
  })
})
