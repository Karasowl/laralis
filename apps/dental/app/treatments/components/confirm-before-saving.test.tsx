import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { ChangeWindows } from './ChangeWindows'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'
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

// An appointment for 2099 that is already paid, so nothing is left to charge
const ahead = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
  service: { id: 's1', name: 'Resina' }, status: 'pending', treatment_date: '2099-03-10', treatment_time: '10:00',
  minutes: 45, margin_pct: 60, price_cents: 250000, amount_paid_cents: 250000, pending_balance_cents: 0,
} as unknown as Treatment

const saving = (...results: SaveResult[]) => {
  const save = vi.fn(async (..._sent: any[]): Promise<SaveResult> => ({ ok: true }))
  results.forEach((result) => save.mockResolvedValueOnce(result))
  return save
}
const touch = (name: string | RegExp) => act(async () => {
  const button = screen.getByRole('button', { name })
  fireEvent.pointerDown(button)
  fireEvent.click(button)
})
/** A person reads the window before answering it */
const press = (name: string | RegExp) => {
  vi.setSystemTime(Date.now() + 1000)
  return touch(name)
}
const asks = (name: string) => screen.findByRole('dialog', { name })
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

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

describe('completing from the menu of the list', () => {
  const openList = (treatment: Treatment, onUpdate = saving()) => {
    const List = () => {
      const { changeStatus, asking, answer, stopAsking } = useStatusChange({ treatments: [treatment], canCharge: true, onUpdate })
      return (
        <>
          <button onClick={() => void changeStatus(treatment, 'completed')}>complete</button>
          <button onClick={() => void changeStatus(treatment, 'cancelled')}>cancel</button>
          <ChangeWindows asking={asking} onClose={stopAsking} onAnswer={answer} />
        </>
      )
    }
    render(<List />)
    return onUpdate
  }

  it('warns when its day has not come, and saves it only if they go ahead', async () => {
    const onUpdate = openList(ahead)
    await press('complete')
    expect(within(await asks('complete.futureTitle')).getByText('Ana Prueba, Resina')).toBeDefined()
    await press('money.back')
    await isClosed()
    expect(onUpdate).not.toHaveBeenCalled()

    await press('complete')
    await press('complete.saveAnyway')
    expect(onUpdate.mock.calls).toEqual([['t1', { status: 'completed', request_id: expect.any(String) }]])
    await isClosed()
  })

  it('still offers to charge what it owes after the warning', async () => {
    const onUpdate = openList({ ...ahead, amount_paid_cents: 0, pending_balance_cents: 250000 } as Treatment)
    await press('complete')
    await press('complete.saveAnyway')
    await asks('title')
    expect(onUpdate).not.toHaveBeenCalled()

    await press('charge')
    expect(onUpdate.mock.calls[0][1]).toMatchObject({ status: 'completed', pending_balance_cents: 0 })
  })

  // The second touch of a hurry fell on the window that had just opened, and charged it or closed it
  it('does not answer the next window with the second touch of a hurry', async () => {
    const onUpdate = openList({ ...ahead, amount_paid_cents: 0, pending_balance_cents: 250000 } as Treatment)
    await press('complete')
    await press('complete.saveAnyway')
    await asks('title')
    await touch('charge')
    await touch('back')
    expect(onUpdate).not.toHaveBeenCalled()
    expect(await asks('title')).toBeDefined()

    await press('charge')
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('closes at once with Escape, which is also the Back button', async () => {
    openList(ahead)
    await press('complete')
    await asks('complete.futureTitle')
    fireEvent.keyDown(document, { key: 'Escape' })
    await isClosed()
  })

  it('says nothing of the day when it is cancelled', async () => {
    const onUpdate = openList({ ...ahead, amount_paid_cents: 0, pending_balance_cents: 250000 } as Treatment)
    await press('cancel')
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })
})

describe('saving the form', () => {
  const openForm = async (target: TreatmentDialogTarget, { onCreate = saving(), onUpdate = saving() } = {}) => {
    const onClose = vi.fn()
    render(
      <TreatmentDialog
        target={target} onClose={onClose} patients={[ahead.patient!]} services={[ahead.service!]} loadingOptions={false}
        loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={onCreate} onUpdate={onUpdate}
      />
    )
    await screen.findByRole('dialog')
    return { onCreate, onUpdate, onClose }
  }
  const newOne = (values: object): TreatmentDialogTarget =>
    ({ kind: 'create', values: { patient_id: 'p1', service_id: 's1', sale_price: 2500, status: 'completed', ...values } })
  const edit = (treatment: Treatment): TreatmentDialogTarget => ({ kind: 'edit', treatment })
  const type = (name: string, value: string) =>
    fireEvent.change(document.getElementById(`treatment-${name}`)!, { target: { value } })
  const inTheFuture = { treatment_date: '2099-03-10', treatment_time: '10:00' }

  it('warns before creating one that is done on a day that has not come', async () => {
    const { onCreate, onClose } = await openForm(newOne(inTheFuture))
    await press('common.save')
    await asks('complete.futureTitle')
    await press('money.back')
    expect(onCreate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    // It was the wrong year
    type('treatment_date', '2026-03-10')
    await press('common.save')
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('goes on with another one after the warning, when that is what they asked for', async () => {
    const { onCreate, onClose } = await openForm(newOne({ ...inTheFuture, notes: 'Primera' }))
    await press('common.saveAndAddAnother')
    await press('complete.saveAnyway')

    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => expect((document.getElementById('treatment-notes') as HTMLTextAreaElement).value).toBe(''))
  })

  it('warns when the date of one that is done is changed, and not when it was already like that', async () => {
    const done = { ...ahead, status: 'completed' } as Treatment
    const { onUpdate } = await openForm(edit(done))
    type('notes', 'Llamar antes')
    await press('common.save')
    expect(onUpdate).toHaveBeenCalledTimes(1)

    type('treatment_date', '2099-04-10')
    await press('common.save')
    await asks('complete.futureTitle')
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })
})
