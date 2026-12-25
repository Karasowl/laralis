import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import type { TreatmentChanges } from '../treatment-form-values'
import { ChangeWindows } from './ChangeWindows'
import { TreatmentDialog } from './TreatmentDialog'
import { useStatusChange } from './use-status-change'

vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string, values?: object) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
}))
vi.mock('@/components/ui/select-with-create', () => ({ SelectWithCreate: () => null }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))
// The real one opens with the keyboard and takes the pointer, which is not under test here
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange }: any) => (
    <select aria-label="state" value={value} onChange={(event) => onValueChange(event.target.value)}>
      {['pending', 'completed', 'cancelled'].map((state) => <option key={state}>{state}</option>)}
    </select>
  ),
  SelectContent: () => null, SelectItem: () => null, SelectTrigger: () => null, SelectValue: () => null,
}))

const cleaning = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
  service: { id: 's1', name: 'Limpieza' }, status: 'completed', treatment_date: '2026-03-10', treatment_time: '10:00',
  minutes: 45, margin_pct: 60, price_cents: 100000, amount_paid_cents: 100000, pending_balance_cents: 0,
} as unknown as Treatment
const paid = { price_cents: 100000, balance_cents: 0, status: 'completed', credit_left_cents: 0 }
const cancelled = { ...cleaning, status: 'cancelled', amount_paid_cents: 0, pending_balance_cents: 100000, credit_left_cents: 100000 } as Treatment
const creditUsed: SaveResult = {
  ok: false, code: 'credit_used', current: { priceCents: 100000, balanceCents: 100000 }, credit: { leftCents: 100000, availableCents: 40000 },
}

type Update = (id: string, changes: TreatmentChanges) => Promise<SaveResult>
const updating = (...results: SaveResult[]) => {
  const update = vi.fn<Update>(async () => ({ ok: true }))
  results.forEach((result) => update.mockResolvedValueOnce(result))
  return update
}
/** What the patient has in favor is remembered, and each test has its own */
const OwnMemory = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
)
/** A person reads the window before answering it */
const press = (name: string | RegExp) => act(async () => {
  vi.setSystemTime(Date.now() + 1000)
  fireEvent.click(screen.getByRole('button', { name }))
})
const asked = (name: string) => screen.findByRole('dialog', { name })
const isGone = (name: string) => waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull())

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ conflicts: [] }))))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the menu of the list', () => {
  const List = ({ treatment, to, onUpdate, canCharge = true }: {
    treatment: Treatment; to: Treatment['status']; onUpdate: Update; canCharge?: boolean
  }) => {
    const { changeStatus, asking, answer, stopAsking } = useStatusChange({ treatments: [treatment], canCharge, onUpdate })
    return (
      <>
        <button onClick={() => void changeStatus(treatment, to)}>change</button>
        <ChangeWindows asking={asking} onClose={stopAsking} onAnswer={answer} />
      </>
    )
  }

  it('asks what happened with the money, and chooses nothing by itself', async () => {
    const onUpdate = updating()
    render(<List treatment={cleaning} to="cancelled" onUpdate={onUpdate} />)
    await press('change')
    const window = within(await asked('title'))
    expect(window.getByText('Ana Prueba, Limpieza')).toBeDefined()
    expect(window.getByText('paid $1,000.00')).toBeDefined()

    await press('cancel')
    expect(window.getByText('choose')).toBeDefined()
    expect(onUpdate).not.toHaveBeenCalled()

    await press(/^credit /)
    await press('cancel')
    expect(onUpdate.mock.calls).toEqual([['t1', {
      status: 'cancelled', money_answer: 'credit', expected_money: [paid], request_id: expect.any(String),
    }]])
    await isGone('title')
  })

  it('takes the reason when it was given back', async () => {
    const onUpdate = updating()
    render(<List treatment={cleaning} to="cancelled" onUpdate={onUpdate} />)
    await press('change')
    const window = within(await asked('title'))
    await press(/^returned /)
    // One that is done is refunded, and the button says so
    await press('button')
    expect(window.getByText('reasonRequired')).toBeDefined()
    expect(onUpdate).not.toHaveBeenCalled()

    fireEvent.change(window.getByRole('textbox'), { target: { value: ' Se mudó ' } })
    await press('button')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({ money_answer: 'returned', refund_reason: 'Se mudó' })
  })

  it('goes back without cancelling, and starts empty the next time', async () => {
    const onUpdate = updating()
    render(<List treatment={cleaning} to="cancelled" onUpdate={onUpdate} />)
    await press('change')
    await asked('title')
    await press(/^credit /)
    await press('back')
    await isGone('title')

    await press('change')
    await asked('title')
    expect(screen.getByRole('button', { name: /^credit / }).getAttribute('aria-pressed')).toBe('false')
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('is the same change when the answer got lost, so the credit is not there twice', async () => {
    const onUpdate = updating({ ok: false, isLost: true })
    render(<List treatment={cleaning} to="cancelled" onUpdate={onUpdate} />)
    await press('change')
    await asked('title')
    await press(/^credit /)
    await press('cancel')
    await press('cancel')

    expect(onUpdate).toHaveBeenCalledTimes(2)
    expect(onUpdate.mock.calls[1]).toEqual(onUpdate.mock.calls[0])
    await isGone('title')
  })

  it('asks when it was charged after the list was read, and nobody had told the person', async () => {
    const owed = { ...cleaning, amount_paid_cents: 0, pending_balance_cents: 100000 } as Treatment
    const onUpdate = updating({ ok: false, code: 'money_answer_required', current: { priceCents: 100000, balanceCents: 60000 } })
    render(<List treatment={owed} to="cancelled" onUpdate={onUpdate} />)
    await press('change')
    // Until the list is read again it still says that nothing was paid
    expect(onUpdate.mock.calls[0][1]).toEqual({ status: 'cancelled' })
    await asked('title')
  })

  it('opens it again without asking while the credit is there', async () => {
    const onUpdate = updating()
    render(<List treatment={cancelled} to="completed" onUpdate={onUpdate} />)
    await press('change')
    expect(onUpdate.mock.calls).toEqual([['t1', { status: 'completed' }]])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('explains that the credit was used, and then offers to charge all of it', async () => {
    const onUpdate = updating(creditUsed)
    render(<List treatment={cancelled} to="completed" onUpdate={onUpdate} />)
    await press('change')
    expect(within(await asked('money.usedTitle')).getByText('money.usedDescription $1,000.00 $400.00')).toBeDefined()

    await press('money.openAnyway')
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect((within(await asked('title')).getByLabelText('paymentAmount') as HTMLInputElement).value).toBe('1000')
    await press('leaveOwed')
    expect(onUpdate.mock.calls[1][1]).toMatchObject({ status: 'completed', without_credit: true })
  })

  it('opens it owing everything when it is still ahead, or leaves it cancelled', async () => {
    const onUpdate = updating(creditUsed, { ok: true }, creditUsed)
    render(<List treatment={cancelled} to="pending" onUpdate={onUpdate} />)
    await press('change')
    await asked('money.usedTitle')
    await press('money.openAnyway')
    expect(onUpdate.mock.calls[1][1]).toMatchObject({ status: 'pending', without_credit: true })
    await isGone('money.usedTitle')

    await press('change')
    await asked('money.usedTitle')
    await press('money.back')
    await isGone('money.usedTitle')
    expect(onUpdate).toHaveBeenCalledTimes(3)
  })
})

describe('the form', () => {
  const openForm = async (treatment: Treatment, onUpdate = updating(), isAllowed: IsAllowed = () => true) => {
    const onClose = vi.fn()
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment }} onClose={onClose} patients={[cleaning.patient!]} services={[cleaning.service!]}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={isAllowed} onCreate={vi.fn()} onUpdate={onUpdate}
      />,
      { wrapper: OwnMemory }
    )
    await screen.findByRole('dialog')
    return { onClose, onUpdate }
  }
  const setState = (state: string) => fireEvent.change(screen.getByLabelText('state'), { target: { value: state } })

  it('asks the same, and saves the rest of the form in the same step', async () => {
    const { onClose, onUpdate } = await openForm(cleaning)
    setState('cancelled')
    fireEvent.change(document.getElementById('treatment-notes')!, { target: { value: 'Pidió cambiarla' } })
    await press('common.save')
    await asked('title')
    expect(onUpdate).not.toHaveBeenCalled()

    await press(/^credit /)
    await press('cancel')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({
      status: 'cancelled', notes: 'Pidió cambiarla', money_answer: 'credit', expected_money: [paid],
    })
    expect(onUpdate.mock.calls[0][1].pending_balance_cents).toBeUndefined()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('goes back to the form with what was written', async () => {
    const { onClose, onUpdate } = await openForm(cleaning)
    setState('cancelled')
    await press('common.save')
    await asked('title')
    await press('back')
    await isGone('title')
    expect((screen.getByLabelText('state') as HTMLSelectElement).value).toBe('cancelled')
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves the difference owed when the price goes up, and asks about the rest when it goes down', async () => {
    const { onUpdate } = await openForm(cleaning)
    const price = document.getElementById('treatment-sale_price')!
    fireEvent.change(price, { target: { value: '1200' } })
    expect((document.getElementById('treatment-pending_balance') as HTMLInputElement).value).toBe('200')

    fireEvent.change(price, { target: { value: '700' } })
    expect(document.getElementById('treatment-pending_balance')).toBeNull()
    await press('common.save')
    expect(within(await asked('title')).getByText('priceLowered $700.00 $1,000.00 $300.00')).toBeDefined()
    expect(onUpdate).not.toHaveBeenCalled()

    // It is not a refund, so the button does not say so
    await press(/^returned returnedHelp/)
    fireEvent.change(screen.getByLabelText(/^reason/), { target: { value: 'Descuento' } })
    await press('save')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({
      price_cents: 70000, pending_balance_cents: 0, expected_money: [paid], money_answer: 'returned', refund_reason: 'Descuento',
    })
  })

  it('says that the credit comes back instead of asking for the money', async () => {
    const { onUpdate } = await openForm(cancelled)
    expect(screen.queryByText(/comesBack/)).toBeNull()
    setState('completed')
    expect(screen.getByText('comesBack $1,000.00')).toBeDefined()
    expect(document.getElementById('treatment-pending_balance')).toBeNull()

    fireEvent.change(document.getElementById('treatment-sale_price')!, { target: { value: '1200' } })
    await press('common.save')
    // 200.00 are left to charge
    expect((within(await asked('title')).getByLabelText('paymentAmount') as HTMLInputElement).value).toBe('200')
    await press('leaveOwed')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({ status: 'completed', price_cents: 120000 })
    expect(onUpdate.mock.calls[0][1].pending_balance_cents).toBeUndefined()
  })

  it.each<[string, Partial<Treatment>, boolean, boolean]>([
    ['one that owes something', { amount_paid_cents: 0, pending_balance_cents: 100000 }, true, true],
    ['one that is paid', {}, true, false],
    ['one that is cancelled', { status: 'cancelled', amount_paid_cents: 0, pending_balance_cents: 100000 }, true, false],
    ['who may not charge', { amount_paid_cents: 0, pending_balance_cents: 100000 }, false, false],
  ])('says where the credit is used to %s: %#', async (_name, money, canCharge, isSaid) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ conflicts: [], data: { balance_cents: 40000, movements: [] } }))))
    await openForm({ ...cleaning, ...money } as Treatment, updating(), (permission) => canCharge || permission !== 'treatments.mark_paid')
    await act(async () => {})
    expect(screen.queryByText('hasCredit $400.00') !== null).toBe(isSaid)
  })

  it('stays in the window that charges when somebody else used the credit meanwhile', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ conflicts: [], data: { balance_cents: 40000, movements: [] } }))))
    const pending = { ...cleaning, status: 'pending', amount_paid_cents: 0, pending_balance_cents: 100000 } as Treatment
    const { onClose, onUpdate } = await openForm(pending, updating({ ok: false, code: 'not_enough_credit' }))
    setState('completed')
    await press('common.save')
    fireEvent.click(await within(await asked('title')).findByRole('checkbox'))
    await press('charge')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({ pending_balance_cents: 0, credit_cents: 40000 })
    expect((screen.getByLabelText('paysNow') as HTMLInputElement).value).toBe('600')

    await press('charge')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not offer twice the credit that comes back with it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ conflicts: [], data: { balance_cents: 100000, movements: [] } }))))
    await openForm(cancelled)
    setState('completed')
    fireEvent.change(document.getElementById('treatment-sale_price')!, { target: { value: '1200' } })
    await press('common.save')
    const window = within(await asked('title'))
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/patients/p1/credit'), expect.anything()))
    await act(async () => {})
    expect(window.queryByRole('checkbox')).toBeNull()
  })

  it('explains that the credit was used, and can save it owing everything', async () => {
    const { onClose, onUpdate } = await openForm(cancelled, updating(creditUsed))
    setState('pending')
    await press('common.save')
    await asked('money.usedTitle')
    await press('money.openAnyway')
    expect(onUpdate.mock.calls[1][1]).toMatchObject({ status: 'pending', without_credit: true })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('lets the server explain it to who may not charge', async () => {
    const denied = updating({ ok: false, code: 'charge_permission_required' })
    const { onClose, onUpdate } = await openForm(cleaning, denied, (permission) => permission !== 'treatments.mark_paid')
    setState('cancelled')
    await press('common.save')
    expect(onUpdate.mock.calls[0][1]).toEqual({ status: 'cancelled', seen: [{ patient_id: 'p1' }] })
    expect(onClose).not.toHaveBeenCalled()
  })
})
