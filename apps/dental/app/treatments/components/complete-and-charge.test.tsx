import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import type { TreatmentChanges } from '../treatment-form-values'
import { ChangeWindows } from './ChangeWindows'
import { TreatmentDialog } from './TreatmentDialog'
import { useStatusChange } from './use-status-change'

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

// 2,500.00 with a deposit of 500.00
const resin = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
  service: { id: 's1', name: 'Resina' }, status: 'pending', treatment_date: '2026-03-10', treatment_time: '10:00',
  minutes: 45, margin_pct: 60, price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
} as unknown as Treatment
const onScreen = { price_cents: 250000, balance_cents: 200000, status: 'pending', credit_left_cents: 0 }
/** What was asked in a window has a name, and is saved once */
const named = { request_id: expect.any(String) }

type Update = (id: string, changes: TreatmentChanges) => Promise<SaveResult>
const updating = (...results: SaveResult[]) => {
  const update = vi.fn<Update>(async () => ({ ok: true }))
  results.forEach((result) => update.mockResolvedValueOnce(result))
  return update
}
const box = (name: string) => document.getElementById(`treatment-${name}`) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } })
const setState = (state: string) => fireEvent.change(screen.getByLabelText('state'), { target: { value: state } })
/** What the patient has in favor is remembered, and each test has its own */
const OwnMemory = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
)
/** A person reads the window before answering it */
const press = (name: string) => act(async () => {
  vi.setSystemTime(Date.now() + 1000)
  fireEvent.click(screen.getByRole('button', { name }))
})
const question = () => screen.findByRole('dialog', { name: 'title' })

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

describe('a treatment in the form', () => {
  const openForm = async (options: {
    treatment?: Treatment; onUpdate?: ReturnType<typeof updating>; onCreate?: any; onClose?: () => void; isAllowed?: IsAllowed
  }) => {
    const { treatment, onUpdate = updating(), onCreate = vi.fn(async () => ({ ok: true })), onClose = vi.fn(), isAllowed = () => true } = options
    render(
      <TreatmentDialog
        target={treatment ? { kind: 'edit', treatment } : { kind: 'create', values: { patient_id: 'p1', service_id: 's1', sale_price: 2500 } }}
        onClose={onClose} patients={[resin.patient!]} services={[resin.service!]} loadingOptions={false}
        loadRelatedData={vi.fn()} isAllowed={isAllowed} onCreate={onCreate} onUpdate={onUpdate}
      />
    )
    await screen.findByRole('dialog')
    return { onUpdate, onCreate, onClose }
  }

  it('starts owing everything but the deposit that is typed', async () => {
    const { onCreate } = await openForm({})
    expect(box('paid').value).toBe('')
    expect(box('pending_balance')).toBeNull()
    expect(screen.getByText('owed')).toBeDefined()
    // Without a price it would say that nothing is left to charge
    const price = box('sale_price').value
    type('sale_price', '')
    expect(screen.queryByText('owed')).toBeNull()
    type('sale_price', price)

    type('paid', '500')
    await press('common.save')
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
      status: 'pending', price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
    }))
  })

  it('does not take a deposit higher than the price', async () => {
    const { onCreate } = await openForm({})
    type('paid', '2500.01')
    await press('common.save')

    expect(await screen.findByText('treatments.errors.depositExceedsPrice')).toBeDefined()
    expect(onCreate).not.toHaveBeenCalled()
    type('paid', '2500')
    await waitFor(() => expect(screen.queryByText('treatments.errors.depositExceedsPrice')).toBeNull())
  })

  it.each([
    ['an appointment with its deposit', {}],
    ['an old appointment that was born paid', { amount_paid_cents: 250000, pending_balance_cents: 0 }],
    ['one that is done and owed', { status: 'completed' }],
    ['one that is done and paid', { status: 'completed', amount_paid_cents: 250000, pending_balance_cents: 0 }],
    ['an old one that only says that it is paid', { status: 'completed', amount_paid_cents: 0, pending_balance_cents: null, is_paid: true }],
    ['a cancelled one', { status: 'cancelled' }],
  ])('is left as it was when nothing is touched: %s', async (_name, saved) => {
    const { onUpdate, onClose } = await openForm({ treatment: { ...resin, ...saved } as Treatment })
    await press('common.save')
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('offers to charge what is left when it is completed, in the same step', async () => {
    const { onUpdate, onClose } = await openForm({ treatment: resin })
    setState('completed')
    expect(box('pending_balance').value).toBe('2000')
    await press('common.save')
    expect(onUpdate).not.toHaveBeenCalled()

    expect((within(await question()).getByLabelText('paymentAmount') as HTMLInputElement).value).toBe('2000')
    await press('charge')
    expect(onUpdate.mock.calls).toEqual([['t1', {
      status: 'completed', pending_balance_cents: 0, expected_money: [onScreen], seen: [{ patient_id: 'p1' }], ...named,
    }]])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves it owed when they say so, and goes back to the form without saving', async () => {
    const { onUpdate, onClose } = await openForm({ treatment: resin })
    setState('completed')
    await press('common.save')
    await question()
    await press('back')
    expect(screen.queryByRole('dialog', { name: 'title' })).toBeNull()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    await press('common.save')
    await question()
    await press('leaveOwed')
    expect(onUpdate.mock.calls[0][1]).toEqual({
      status: 'completed', expected_money: [onScreen], seen: [{ patient_id: 'p1' }], ...named,
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not ask who may not charge', async () => {
    const { onUpdate } = await openForm({ treatment: resin, isAllowed: (permission) => permission !== 'treatments.mark_paid' })
    setState('completed')
    await press('common.save')
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('charges only once when the answer gets lost and it is sent again', async () => {
    const { onUpdate, onClose } = await openForm({ treatment: resin, onUpdate: updating({ ok: false, isLost: true }) })
    setState('completed')
    await press('common.save')
    await question()
    await press('charge')
    expect(onClose).not.toHaveBeenCalled()

    // The same change over the money that the window shows, so the server can tell that it was already saved
    await press('charge')
    expect(onUpdate.mock.calls[1]).toEqual(onUpdate.mock.calls[0])
    expect(onUpdate.mock.calls[1][1]).toMatchObject({ status: 'completed', pending_balance_cents: 0, expected_money: [onScreen] })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows what is owed now when somebody charged meanwhile', async () => {
    const charged = { ok: false, code: 'balance_changed', current: { priceCents: 250000, balanceCents: 150000 } } as SaveResult
    const { onUpdate } = await openForm({ treatment: resin, onUpdate: updating(charged) })
    setState('completed')
    await press('common.save')
    const amount = within(await question()).getByLabelText('paymentAmount') as HTMLInputElement
    await press('charge')

    await waitFor(() => expect(amount.value).toBe(''))
    fireEvent.change(amount, { target: { value: '1500' } })
    await press('charge')
    expect(onUpdate.mock.calls[1][1]).toMatchObject({
      pending_balance_cents: 0, expected_money: [{ ...onScreen, balance_cents: 150000 }],
    })
  })
})

describe('the menu of the list', () => {
  const List = ({ treatments, onUpdate, canCharge = true }: { treatments: Treatment[]; onUpdate: Update; canCharge?: boolean }) => {
    const { changeStatus, asking, answer, stopAsking } = useStatusChange({ treatments, canCharge, onUpdate })
    return (
      <>
        <button onClick={() => void changeStatus(resin, 'completed')}>complete</button>
        <ChangeWindows asking={asking} onClose={stopAsking} onAnswer={answer} />
      </>
    )
  }

  it('charges all of it in one touch, or a part', async () => {
    const onUpdate = updating()
    render(<List treatments={[resin]} onUpdate={onUpdate} />)
    await press('complete')
    await question()
    await press('charge')
    expect(onUpdate.mock.calls).toEqual([['t1', { status: 'completed', pending_balance_cents: 0, expected_money: [onScreen], ...named }]])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await press('complete')
    fireEvent.change(within(await question()).getByLabelText('paymentAmount'), { target: { value: '750.50' } })
    await press('charge')
    expect(onUpdate.mock.calls[1][1]).toMatchObject({ pending_balance_cents: 124950 })
  })

  it('charges it with what the patient has in favor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { balance_cents: 80000, movements: [] } }))))
    const onUpdate = updating()
    render(<List treatments={[resin]} onUpdate={onUpdate} />, { wrapper: OwnMemory })
    await press('complete')
    fireEvent.click(await within(await question()).findByRole('checkbox'))
    expect((screen.getByLabelText('paysNow') as HTMLInputElement).value).toBe('1200')
    fireEvent.change(screen.getByLabelText('paysNow'), { target: { value: '1000' } })
    await press('charge')
    expect(onUpdate.mock.calls[0][1]).toEqual({
      status: 'completed', pending_balance_cents: 20000, credit_cents: 80000, expected_money: [onScreen], ...named,
    })
  })

  it('stays with what was typed when somebody else used the credit meanwhile', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { balance_cents: 80000, movements: [] } }))))
    const onUpdate = updating({ ok: false, code: 'not_enough_credit' })
    render(<List treatments={[resin]} onUpdate={onUpdate} />, { wrapper: OwnMemory })
    await press('complete')
    fireEvent.click(await within(await question()).findByRole('checkbox'))
    fireEvent.change(screen.getByLabelText('creditAmount'), { target: { value: '300' } })
    await press('charge')
    expect((screen.getByLabelText('creditAmount') as HTMLInputElement).value).toBe('300')
    await press('charge')
    expect(onUpdate.mock.calls[1]).toEqual(onUpdate.mock.calls[0])
  })

  it('leaves it owed in one touch too', async () => {
    const onUpdate = updating()
    render(<List treatments={[resin]} onUpdate={onUpdate} />)
    await press('complete')
    await question()
    await press('leaveOwed')
    expect(onUpdate.mock.calls).toEqual([['t1', { status: 'completed', expected_money: [onScreen], ...named }]])
  })

  it('completes it at once when who does it may not charge', async () => {
    const onUpdate = updating()
    render(<List treatments={[resin]} onUpdate={onUpdate} canCharge={false} />)
    await press('complete')
    expect(onUpdate.mock.calls).toEqual([['t1', { status: 'completed' }]])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is done when the list shows what was charged and its answer got lost', async () => {
    const onUpdate = updating({ ok: false, isLost: true })
    const { rerender } = render(<List treatments={[resin]} onUpdate={onUpdate} />)
    await press('complete')
    await question()
    await press('charge')
    expect(screen.queryByRole('dialog')).not.toBeNull()

    rerender(<List treatments={[{ ...resin, status: 'completed', amount_paid_cents: 250000, pending_balance_cents: 0 }]} onUpdate={onUpdate} />)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('does not lose sight of what is owed when somebody charged and the row is not in the list', async () => {
    const onUpdate = updating({ ok: false, code: 'balance_changed', current: { priceCents: 250000, balanceCents: 40000 } })
    const { result } = renderHook(() => useStatusChange({ treatments: [], canCharge: true, onUpdate }))
    await act(() => result.current.changeStatus(resin, 'completed'))
    await act(async () => { await result.current.answer({ pending_balance_cents: 0 }) })
    expect(result.current.asking?.treatment).toMatchObject({ pending_balance_cents: 40000, amount_paid_cents: 210000 })
  })
})
