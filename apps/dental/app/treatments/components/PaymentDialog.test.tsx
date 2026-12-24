import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PaymentDialog } from './PaymentDialog'

const toast = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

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

  it('does not take an amount typed behind the one that was there', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true }))
    render(
      <PaymentDialog open onOpenChange={vi.fn()} treatment={{ ...treatment, pending_balance_cents: 2575 }} onSubmit={onSubmit} />
    )
    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    expect(amountInput.value).toBe('25.75')

    // They wanted to charge 10, and only owe 25.75
    fireEvent.change(amountInput, { target: { value: '25.7510' } })
    fireEvent.submit(amountInput)

    expect(screen.getByText('tooManyDecimals')).toBeDefined()
    expect(amountInput.getAttribute('aria-invalid')).toBe('true')
    expect((screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement).disabled).toBe(true)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('selects the amount it wrote on the first touch, so what is typed takes its place', () => {
    const select = vi.spyOn(HTMLInputElement.prototype, 'select')
    render(<PaymentDialog open onOpenChange={vi.fn()} treatment={treatment} onSubmit={vi.fn(async () => ({ ok: true }))} />)
    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    const touch = () => {
      select.mockClear()
      const staysSelected = !fireEvent.mouseUp(amountInput)
      fireEvent.click(amountInput)
      return { selects: select.mock.calls.length, staysSelected }
    }
    const all = { selects: 1, staysSelected: true }
    const onlyCursor = { selects: 0, staysSelected: false }

    // The second one is to put the cursor somewhere
    expect([touch(), touch()]).toEqual([all, onlyCursor])

    fireEvent.click(screen.getByRole('button', { name: 'payFull' }))
    expect(touch()).toEqual(all)

    fireEvent.click(screen.getByRole('button', { name: 'payFull' }))
    fireEvent.change(amountInput, { target: { value: '10' } })
    expect(touch()).toEqual(onlyCursor)
    select.mockRestore()
  })

  it('says what was paid also when an old one does not have it', () => {
    render(
      <PaymentDialog open onOpenChange={vi.fn()} treatment={{ ...treatment, amount_paid_cents: 0 }} onSubmit={vi.fn(async () => ({ ok: true }))} />
    )
    expect(screen.getByText('paid: $75.00')).toBeDefined()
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

  /** Pays 10.00 of the 25.00 that are owed, and then the list says that `left` are owed */
  const payAndLeave = async (left: number, result: { ok: false; isLost?: boolean }) => {
    const onSubmit = vi.fn(async () => result)
    const onOpenChange = vi.fn()
    const dialog = (pending_balance_cents: number) => (
      <PaymentDialog open onOpenChange={onOpenChange} treatment={{ ...treatment, pending_balance_cents }} onSubmit={onSubmit} />
    )
    const { rerender } = render(dialog(2500))
    const amountInput = screen.getByLabelText('paymentAmount') as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '10' } })
    fireEvent.submit(amountInput)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    rerender(dialog(left))
    return { amountInput, onOpenChange }
  }

  it.each([
    ['nothing got lost', 1500, { ok: false }],
    ['it is not what was paid here', 500, { ok: false, isLost: true }],
  ] as const)('asks to look again when the balance changes and %s', async (_name, left, result) => {
    const { amountInput, onOpenChange } = await payAndLeave(left, result)

    await waitFor(() => expect(amountInput.value).toBe(''))
    expect(screen.getByText('balanceChanged')).toBeDefined()
    expect((screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement).disabled).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('is done when the list shows the payment whose answer got lost', async () => {
    const { onOpenChange } = await payAndLeave(1500, { ok: false, isLost: true })

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith('paymentSuccess')
    expect(screen.queryByText('balanceChanged')).toBeNull()
  })

  it('closes when there is nothing to charge anymore', async () => {
    const onOpenChange = vi.fn()
    render(
      <PaymentDialog open onOpenChange={onOpenChange} treatment={treatment} onSubmit={async () => ({ ok: false, isFinal: true })} />
    )
    fireEvent.submit(screen.getByLabelText('paymentAmount'))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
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
