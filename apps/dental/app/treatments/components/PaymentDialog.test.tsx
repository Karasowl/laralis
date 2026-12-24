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

    // With the balance on screen, so the server can tell a second try from a second payment
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('treatment-1', 1010, 2500))
    await waitFor(() => expect((screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement).disabled).toBe(false))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(amountInput.value).toBe('10.10')
  })

  it('asks to look again when the balance changes with the window open', async () => {
    const onSubmit = vi.fn(async () => ({ ok: false }))
    const dialog = (pending_balance_cents: number) => (
      <PaymentDialog open onOpenChange={vi.fn()} treatment={{ ...treatment, pending_balance_cents }} onSubmit={onSubmit} />
    )
    const { rerender } = render(dialog(2500))
    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '10' } })
    fireEvent.submit(amountInput)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))

    // The first 10.00 were saved and the answer got lost: 15.00 are left
    rerender(dialog(1500))

    await waitFor(() => expect(amountInput.value).toBe(''))
    expect(screen.getByText('balanceChanged')).toBeDefined()
    expect((screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the amount typed when the list refreshes and nothing changed', async () => {
    const dialog = () => (
      <PaymentDialog open onOpenChange={vi.fn()} treatment={{ ...treatment }} onSubmit={vi.fn(async () => ({ ok: true }))} />
    )
    const { rerender } = render(dialog())
    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '10' } })

    rerender(dialog())

    expect(amountInput.value).toBe('10')
  })

  it('does not charge with the Enter that opened it still pressed, nor changes the amount with the wheel', () => {
    render(<PaymentDialog open onOpenChange={vi.fn()} treatment={treatment} onSubmit={vi.fn(async () => ({ ok: true }))} />)
    const amountInput = screen.getByLabelText('paymentAmount')
    amountInput.focus()

    // False when the browser is told not to do what it does with that key, which here is to send the form
    expect(fireEvent.keyDown(amountInput, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(amountInput, { key: 'Enter' })).toBe(true)

    // The browser only changes the number that has the cursor
    fireEvent.wheel(amountInput)
    expect(document.activeElement).not.toBe(amountInput)
  })
})
