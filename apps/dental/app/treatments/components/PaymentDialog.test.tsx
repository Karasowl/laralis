import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { mutate, SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Charge, SaveResult } from '@/hooks/use-treatments'
import { getLocalDateISO } from '@/lib/utils'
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

  // The money counts on the day of the treatment, and whoever charges looks for it in this month
  it.each([
    ['of another month, already done', { treatment_date: '2020-01-10', status: 'completed' }, true],
    ['of this month', { treatment_date: getLocalDateISO(), status: 'completed' }, false],
    ['that is still an appointment', { treatment_date: '2020-01-10', status: 'pending' }, false],
  ])('says in which month it is going to count, for a treatment %s', (_name, changes, says) => {
    render(<PaymentDialog open onOpenChange={vi.fn()} treatment={{ ...treatment, ...changes }} onSubmit={vi.fn(async () => ({ ok: true }))} />)

    expect(screen.queryByText('countsInMonth') !== null).toBe(says)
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
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('treatment-1', { amountCents: 1010, creditCents: 0, balanceCents: 2500 }))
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

describe('paying with what the patient has in favor', () => {
  const crown = { id: 'crown', patient_id: 'ana', price_cents: 90000, amount_paid_cents: 0, pending_balance_cents: 90000 }
  let inFavorCents: number

  beforeEach(() => {
    inFavorCents = 100000
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.startsWith('/api/patients/ana/credit')
      ? new Response(JSON.stringify({ data: { balance_cents: inFavorCents, movements: [] } }))
      : new Response('{}', { status: 404 })))
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })
  afterEach(() => vi.unstubAllGlobals())

  type Submit = (id: string, charge: Charge) => Promise<SaveResult>
  const open = async (options: { onSubmit?: Submit; onOpenChange?: () => void; creditTakenCents?: number } = {}) => {
    const { onSubmit = vi.fn<Submit>(async () => ({ ok: true })), onOpenChange = vi.fn(), creditTakenCents } = options
    const memory = new Map()
    const dialog = (pending_balance_cents: number) => (
      <SWRConfig value={{ provider: () => memory }}>
        <PaymentDialog
          open onOpenChange={onOpenChange} treatment={{ ...crown, pending_balance_cents }}
          onSubmit={onSubmit} creditTakenCents={creditTakenCents}
        />
      </SWRConfig>
    )
    const { rerender } = render(dialog(90000))
    return { onSubmit, onOpenChange, showBalance: (cents: number) => rerender(dialog(cents)) }
  }
  const use = () => screen.findByRole('checkbox')
  const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement
  const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } })
  const submit = () => screen.getByRole('button', { name: 'registerPayment' }) as HTMLButtonElement
  const press = (button: HTMLElement) => act(async () => { fireEvent.click(button) })

  it('offers it without choosing for them, and pays all that is owed with it', async () => {
    const { onSubmit } = await open()
    expect((await use()).getAttribute('aria-checked')).toBe('false')
    expect(box('paymentAmount').value).toBe('900')

    await press(await use())
    expect([box('creditAmount').value, box('paysNow').value]).toEqual(['900', '0'])
    await press(submit())
    expect(onSubmit).toHaveBeenCalledWith('crown', { amountCents: 0, creditCents: 90000, balanceCents: 90000 })
  })

  it('uses a part, and what they pay now is the rest', async () => {
    const { onSubmit } = await open()
    await press(await use())
    type('creditAmount', '600')
    expect(box('paysNow').value).toBe('300')

    await press(submit())
    expect(onSubmit).toHaveBeenCalledWith('crown', { amountCents: 30000, creditCents: 60000, balanceCents: 90000 })
  })

  it('goes together with what was typed before, and leaves the rest owed', async () => {
    const { onSubmit } = await open()
    await use()
    type('paymentAmount', '300')
    await press(await use())
    expect(box('creditAmount').value).toBe('600')

    type('creditAmount', '200.50')
    expect(box('paysNow').value).toBe('300')
    await press(submit())
    expect(onSubmit).toHaveBeenCalledWith('crown', { amountCents: 30000, creditCents: 20050, balanceCents: 90000 })
  })

  it('does not take more than there is, nor more than what is owed', async () => {
    inFavorCents = 40000
    await open()
    await press(await use())
    expect([box('creditAmount').value, box('paysNow').value]).toEqual(['400', '500'])

    type('creditAmount', '400.01')
    expect(screen.getByText('creditExceedsAvailable')).toBeDefined()
    expect(submit().disabled).toBe(true)
    type('creditAmount', '400')
    type('paysNow', '500.01')
    expect(screen.getByText('amountExceedsBalance')).toBeDefined()
    expect(submit().disabled).toBe(true)
    type('creditAmount', '')
    expect(submit().disabled).toBe(true)
  })

  it('charges as always when they change their mind', async () => {
    const { onSubmit } = await open()
    await press(await use())
    await press(await use())
    expect(box('paymentAmount').value).toBe('900')
    await press(submit())
    expect(onSubmit).toHaveBeenCalledWith('crown', { amountCents: 90000, creditCents: 0, balanceCents: 90000 })
  })

  it('is not offered when there is none, or the same change takes all of it', async () => {
    await open({ creditTakenCents: 100000 })
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('stays open with what there is now when somebody else used it meanwhile', async () => {
    const onOpenChange = vi.fn()
    render(<PaymentDialog open onOpenChange={onOpenChange} treatment={crown} onSubmit={async () => ({ ok: false, code: 'not_enough_credit' })} />)
    await press(await use())
    await press(submit())
    expect(onOpenChange).not.toHaveBeenCalled()

    // Every change that is sent brings again what is on screen
    inFavorCents = 50000
    await act(async () => { await mutate((key) => String(key).startsWith('/api/patients/ana/credit')) })
    expect(await screen.findByText('creditExceedsAvailable')).toBeDefined()
    expect(submit().disabled).toBe(true)
    type('creditAmount', '500')
    expect(box('paysNow').value).toBe('400')
    expect(submit().disabled).toBe(false)
  })

  it('is done when the list shows the payment whose answer got lost', async () => {
    const { onOpenChange, showBalance } = await open({ onSubmit: async () => ({ ok: false, isLost: true }) })
    await press(await use())
    type('creditAmount', '600')
    type('paysNow', '100')
    await press(submit())
    expect(onOpenChange).not.toHaveBeenCalled()

    showBalance(20000)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('is not used anymore when what is owed changed, and they look at it again', async () => {
    const { showBalance } = await open()
    await press(await use())
    showBalance(50000)
    await waitFor(() => expect(screen.getByText('balanceChanged')).toBeDefined())
    expect(screen.queryByLabelText('creditAmount')).toBeNull()
    expect(box('paymentAmount').value).toBe('')
  })
})
