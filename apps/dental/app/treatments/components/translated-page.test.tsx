import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoadFailed } from '@/app/treatments/calendar/components/CalendarNotices'
import { RefundDialog } from '@/components/ui/RefundDialog'
import { translatePage } from '@/lib/patients/translated-page'
import { ListSearch } from './ListSearch'
import { PaymentDialog } from './PaymentDialog'
import { StatusMenu } from './StatusMenu'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
// The real picker, without the wizard of the services: it is brought in a way that only the app understands
vi.mock('@/components/ui/select-with-create', async (importOriginal) => {
  const { SelectWithCreate } = await importOriginal<typeof import('@/components/ui/select-with-create')>()
  return { SelectWithCreate: (props: any) => <SelectWithCreate {...props} createMode="default" /> }
})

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

const newOne = { kind: 'create', values: {} } as const
const appointment = {
  kind: 'edit',
  treatment: {
    id: 't2', patient_id: 'p1', service_id: 's1', status: 'pending', treatment_date: '2027-01-15', treatment_time: '10:00',
    minutes: 45, price_cents: 80000,
  },
} as unknown as TreatmentDialogTarget

function Treatments({ opened }: { opened: TreatmentDialogTarget }) {
  const [target, setTarget] = useState<TreatmentDialogTarget | null>(opened)
  return (
    <TreatmentDialog
      target={target} onClose={() => setTarget(null)} patients={[]} services={[]} loadingOptions={false}
      loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()}
    />
  )
}
const openForm = async (opened: TreatmentDialogTarget) => {
  // What the lists need from the browser, and jsdom does not have
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
  await step(() => render(<Treatments opened={opened} />))
}

it.each([['a new treatment', newOne], ['an appointment', appointment]])(
  '%s opens and closes with the page translated by the browser',
  async (_name, opened) => {
    await openForm(opened)
    await step(() => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  }
)

it('the state is chosen in the form with the page translated by the browser', async () => {
  await openForm(newOne)
  const status = () => screen.getByRole('combobox', { name: /fields.status/ })
  await step(() => fireEvent.keyDown(status(), { key: 'Enter' }))
  await step(() => fireEvent.keyDown(screen.getByRole('option', { name: 'treatments.states.completed' }), { key: 'Enter' }))
  expect(status().textContent).toBe('treatments.states.completed')

  // And again, because what was chosen is painted in another way than the first one
  await step(() => fireEvent.keyDown(status(), { key: 'Enter' }))
  await step(() => fireEvent.keyDown(screen.getByRole('option', { name: 'treatments.states.cancelled' }), { key: 'Enter' }))
  expect(status().textContent).toBe('treatments.states.cancelled')
})
