import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoadFailed } from '@/app/treatments/calendar/components/CalendarNotices'
import { RefundDialog } from '@/components/ui/RefundDialog'
import { translatePage } from '@/lib/patients/translated-page'
import { ListSearch } from './ListSearch'
import { PaymentDialog } from './PaymentDialog'
import { StatusMenu } from './StatusMenu'

const treatment = { id: 't1', price_cents: 10000, amount_paid_cents: 0, pending_balance_cents: 10000 }

/** What is being saved, until the test says how it ended */
let finish: (result: any) => void
const save = () => new Promise<any>((resolve) => { finish = resolve })
/** The browser translates what is new right after it is painted */
const step = (action: () => void) => act(async () => action())

let stopTranslating: () => void
beforeEach(() => { stopTranslating = translatePage() })
afterEach(() => stopTranslating())

// Putting the sign of saving next to a loose text took the whole screen away
it('a payment that fails can be tried again with the page translated by the browser', async () => {
  render(<PaymentDialog open onOpenChange={vi.fn()} treatment={treatment} onSubmit={save} />)
  await step(() => fireEvent.submit(screen.getByLabelText('paymentAmount')))
  await step(() => finish({ ok: false }))

  expect(screen.getByRole('button', { name: 'registerPayment' })).toBeDefined()
})

it('a refund that fails can be tried again with the page translated by the browser', async () => {
  render(<RefundDialog open onOpenChange={vi.fn()} onConfirm={save} />)
  await step(() => fireEvent.change(screen.getByRole('textbox'), { target: { value: 'reason' } }))
  await step(() => fireEvent.click(screen.getByRole('button', { name: 'button' })))
  await step(() => finish(false))

  expect(screen.getByRole('button', { name: 'button' })).toBeDefined()
})

it('the state changes with the page translated by the browser', async () => {
  render(<StatusMenu value="pending" onChange={save} />)
  await step(() => fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' }))
  await step(() => fireEvent.click(screen.getByRole('menuitemradio', { name: 'states.completed' })))
  await step(() => finish(undefined))

  expect(screen.getByText('states.pending')).toBeDefined()
})

it('the list counts again with the page translated by the browser', async () => {
  const listWith = (total?: number) => (
    <ListSearch search="" onSearch={vi.fn()} placeholder="search" total={total} noun="patients" />
  )
  const { rerender } = render(listWith(3))
  await step(() => rerender(listWith()))
  await step(() => rerender(listWith(12)))

  expect(screen.getByText('12')).toBeDefined()
})

it('the calendar tries again with the page translated by the browser', async () => {
  const screenWith = (isRetrying: boolean) => <LoadFailed isRetrying={isRetrying} onRetry={vi.fn()} />
  const { rerender } = render(screenWith(false))
  await step(() => rerender(screenWith(true)))
  await step(() => rerender(screenWith(false)))

  expect(screen.getByRole('button', { name: 'retry' })).toBeDefined()
})
