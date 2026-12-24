import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import type { IsAllowed } from '@/lib/patients/use-allowed'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'

vi.mock('@/components/ui/select-with-create', () => ({
  SelectWithCreate: ({ options, onValueChange, canCreate, createLabel, onCreateSubmit, disabled }: any) => (
    <div>
      {options.map((option: any) => (
        <button key={option.value} type="button" disabled={disabled} onClick={() => onValueChange(option.value)}>{option.label}</button>
      ))}
      {canCreate && (
        <button type="button" onClick={() => onCreateSubmit(quickForm).catch(() => { toast.error('picker') })}>{createLabel}</button>
      )}
    </div>
  ),
}))
const quickForm = { first_name: 'Eva', last_name: 'Prueba' }
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))

const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' }
const service = { id: 's1', name: 'Limpieza' }
const treatment = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient, service, status: 'pending',
  treatment_date: '2027-01-15', treatment_time: '10:00', minutes: 45, price_cents: 80000, margin_pct: 60,
  fixed_cost_per_minute_cents: 500, variable_cost_cents: 5000, notes: 'Alérgica al látex',
} as unknown as Treatment

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ conflicts: [] })))

const open = (isAllowed: IsAllowed) => render(
  <TreatmentDialog
    target={{ kind: 'edit', treatment }}
    onClose={vi.fn()}
    clinicId="c1"
    patients={[patient] as never}
    services={[service] as never}
    loadingOptions={false}
    loadRelatedData={vi.fn()}
    isAllowed={isAllowed}
    onCreate={vi.fn()}
    onUpdate={vi.fn()}
  />
)

beforeEach(() => {
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => vi.unstubAllGlobals())

describe('an appointment opened from the calendar', () => {
  it('can be changed by whoever has permission', async () => {
    open(() => true)

    expect(await screen.findByRole('dialog', { name: 'treatments.editTreatment' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'common.save' })).toBeDefined()
    expect((document.getElementById('treatment-sale_price') as HTMLInputElement).matches(':disabled')).toBe(false)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })

  it('can only be read by whoever may not change it', async () => {
    open((permission) => permission !== 'treatments.edit')

    expect(await screen.findByRole('dialog', { name: 'treatments.treatmentDetails' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'common.save' })).toBeNull()
    expect(screen.getByDisplayValue('Alérgica al látex')).toBeDefined()
    for (const field of ['treatment_date', 'minutes', 'sale_price', 'notes']) {
      expect(document.getElementById(`treatment-${field}`)?.matches(':disabled')).toBe(true)
    }

    // Asking who else has that hour also needs the permission, and would only fail
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('closes without asking, because nothing could change', async () => {
    const onClose = vi.fn()
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment }} onClose={onClose} patients={[]} services={[]} loadingOptions={false}
        loadRelatedData={vi.fn()} isAllowed={() => false} onCreate={vi.fn()} onUpdate={vi.fn()}
      />
    )
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('a form that is being saved', () => {
  it('neither closes nor asks until the answer comes', async () => {
    let finish = (_result: { ok: boolean }) => {}
    const onUpdate = vi.fn(() => new Promise<{ ok: boolean }>((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment }} onClose={onClose} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    )
    fireEvent.change(await screen.findByDisplayValue('Alérgica al látex'), { target: { value: 'Alérgica a la penicilina' } })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('confirm')).toBeNull()

    await act(async () => finish({ ok: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('the money of a treatment that is owed', () => {
  // 800.00, of which 300.00 are paid
  const owed: Treatment = { ...treatment, status: 'completed', amount_paid_cents: 30000, pending_balance_cents: 50000 }
  const field = (name: string) => document.getElementById(`treatment-${name}`) as HTMLInputElement
  const type = (name: string, value: string) => {
    fireEvent.focus(field(name))
    fireEvent.change(field(name), { target: { value } })
    fireEvent.blur(field(name))
  }
  const openOwed = async (onUpdate: (...args: any[]) => Promise<any>) => {
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment: owed }} onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    )
    await screen.findByRole('dialog')
  }

  it('moves the balance with the price', async () => {
    const onUpdate = vi.fn(async () => ({ ok: true }))
    await openOwed(onUpdate)
    expect(field('pending_balance').value).toBe('500')

    type('sale_price', '1000')
    expect(field('pending_balance').value).toBe('700')

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('t1', expect.objectContaining({
      price_cents: 100000, pending_balance_cents: 70000, expected_money: [{ price_cents: 80000, balance_cents: 50000 }],
    })))
  })

  it('remembers what is owed after a price typed wrong', async () => {
    const onUpdate = vi.fn(async () => ({ ok: true }))
    await openOwed(onUpdate)

    type('sale_price', '80')
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    expect(await screen.findByText('treatments.errors.priceBelowPaid')).toBeDefined()
    expect(onUpdate).not.toHaveBeenCalled()

    type('sale_price', '800')
    await waitFor(() => expect(screen.queryByText('treatments.errors.priceBelowPaid')).toBeNull())
    expect(field('pending_balance').value).toBe('500')
  })

  it('keeps the balance that somebody types, whatever they do to the price', async () => {
    const onUpdate = vi.fn(async () => ({ ok: true }))
    await openOwed(onUpdate)

    // It costs 200.00 more, and they pay them there
    type('sale_price', '1000')
    type('pending_balance', '500')
    type('sale_price', '1100')
    expect(field('pending_balance').value).toBe('500')

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('t1', expect.objectContaining({
      price_cents: 110000, pending_balance_cents: 50000,
    })))
  })

  it('sends again the price that was there, when the answer to a wrong one got lost', async () => {
    const onUpdate = vi.fn(async (..._args: any[]): Promise<any> => ({ ok: true }))
    onUpdate.mockResolvedValueOnce({ ok: false, isLost: true })
    await openOwed(onUpdate)
    type('sale_price', '8000')
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))

    // Closing it now would leave the wrong one, if it was saved
    type('sale_price', '800')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'keepEditing' }))

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2))
    expect(onUpdate.mock.calls[1][1]).toMatchObject({
      price_cents: 80000, pending_balance_cents: 50000,
      expected_money: [{ price_cents: 80000, balance_cents: 50000 }, { price_cents: 800000, balance_cents: 770000 }],
    })
  })

  it('shows what is owed now when somebody charged with the form open', async () => {
    const onUpdate = vi.fn(async (..._args: any[]): Promise<any> => ({
      ok: false, code: 'balance_changed', current: { priceCents: 80000, balanceCents: 10000 },
    }))
    await openOwed(onUpdate)
    type('sale_price', '1000')
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(field('pending_balance').value).toBe('300'))

    onUpdate.mockResolvedValue({ ok: true })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2))
    expect(onUpdate.mock.calls[1][1]).toMatchObject({
      price_cents: 100000, pending_balance_cents: 30000, expected_money: [{ price_cents: 80000, balance_cents: 10000 }],
    })
  })
})

describe('an error that another field puts right', () => {
  const box = (name: string) => document.getElementById(`treatment-${name}`) as HTMLInputElement
  const write = (name: string, value: string) => fireEvent.change(box(name), { target: { value } })
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
  const openWith = async (values: object, target?: Treatment) => {
    render(
      <TreatmentDialog
        target={target ? { kind: 'edit', treatment: target } : { kind: 'create', values: { patient_id: 'p1', service_id: 's1', ...values } }}
        onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()}
      />
    )
    await screen.findByRole('dialog')
  }
  const goes = (message: string) => waitFor(() => expect(screen.queryByText(message)).toBeNull())

  it('goes when a completed one gets its price', async () => {
    await openWith({ status: 'completed', sale_price: 0 })
    save()
    await screen.findByText('treatments.errors.completedRequiresPrice')

    write('sale_price', '350')
    await goes('treatments.errors.completedRequiresPrice')
  })

  it('goes when the price is enough for what is owed', async () => {
    await openWith({ status: 'completed', sale_price: 350, pending_balance: 500 })
    save()
    await screen.findByText('treatments.errors.balanceExceedsPrice')

    write('sale_price', '800')
    await goes('treatments.errors.balanceExceedsPrice')
  })

  it('goes when the day is not ahead anymore', async () => {
    await openWith({ sale_price: 350, treatment_date: '2099-04-10' })
    save()
    // The help under the hour says the same, so this one is told by its colour
    const inRed = () => document.querySelector('p.text-destructive')?.textContent
    await waitFor(() => expect(inRed()).toBe('settings.calendar.timeRequired'))

    write('treatment_date', '2026-01-10')
    await waitFor(() => expect(inRed()).toBeUndefined())
  })

  it('is not there when another one is opened', async () => {
    const dialog = (target: { kind: 'create'; values: object } | null) => (
      <TreatmentDialog
        target={target} onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()}
      />
    )
    const { rerender } = render(dialog({ kind: 'create', values: {} }))
    await screen.findByRole('dialog')
    save()
    await screen.findByText('treatments.errors.patientRequired')

    rerender(dialog(null))
    rerender(dialog({ kind: 'create', values: {} }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
    expect(screen.queryByText(/errors/)).toBeNull()
  })

  it('goes when they correct what is owed instead of the price', async () => {
    await openWith({}, { ...treatment, status: 'completed', amount_paid_cents: 30000, pending_balance_cents: 50000 })
    write('sale_price', '200')
    save()
    await screen.findByText('treatments.errors.priceBelowPaid')

    write('pending_balance', '150')
    await goes('treatments.errors.priceBelowPaid')
  })
})

describe('the warning that somebody else has that hour', () => {
  it('says which form asks, because what it saves may be there already', async () => {
    const onCreate = vi.fn(async (_payload: { request_id?: string }) => ({ ok: false }))
    render(
      <TreatmentDialog
        target={{ kind: 'create', values: { patient_id: 'p1', service_id: 's1', sale_price: 500 } }}
        onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={onCreate} onUpdate={vi.fn()}
      />
    )
    await screen.findByRole('dialog')
    fireEvent.change(document.getElementById('treatment-treatment_time')!, { target: { value: '10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const [[, asked]] = fetchMock.mock.calls as unknown as [string, RequestInit][]
    expect(JSON.parse(String(asked.body))).toMatchObject({ time: '10:00', request_id: expect.any(String) })
    expect(onCreate.mock.calls[0][0].request_id).toBe(JSON.parse(String(asked.body)).request_id)
  })
})

describe('notes that somebody else changed with the form open', () => {
  it('are shown without losing what is typed, and only then saving again goes through', async () => {
    const onUpdate = vi.fn(async (..._sent: unknown[]): Promise<SaveResult> => ({ ok: true }))
    onUpdate.mockResolvedValueOnce({ ok: false, code: 'changed_meanwhile', changed: { notes: '' } })
    const dialog = (target: TreatmentDialogTarget) => (
      <TreatmentDialog
        target={target} onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    )
    const { rerender } = render(dialog({ kind: 'edit', treatment }))
    await screen.findByRole('dialog')
    const notes = () => document.getElementById('treatment-notes') as HTMLTextAreaElement
    fireEvent.change(notes(), { target: { value: 'Alérgica al látex y al yodo' } })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))

    // Even when what they did was to erase them
    await waitFor(() => expect(document.getElementById('changed-meanwhile')?.textContent).toContain('empty'))
    expect(notes().value).toBe('Alérgica al látex y al yodo')
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2))
    expect(onUpdate.mock.calls[1][1]).toEqual({ notes: 'Alérgica al látex y al yodo', seen: [{ patient_id: 'p1', notes: '' }] })

    rerender(dialog({ kind: 'edit', treatment: { ...treatment, id: 't2' } }))
    await waitFor(() => expect(document.getElementById('changed-meanwhile')).toBeNull())
  })

  it('leaves the treatment to the patient that somebody else corrected', async () => {
    const other = { id: 'p2', first_name: 'Luis', last_name: 'Prueba' }
    const onUpdate = vi.fn(async (..._args: any[]): Promise<any> => ({ ok: true }))
    onUpdate.mockResolvedValueOnce({ ok: false, code: 'changed_meanwhile', changed: { patient_id: 'p2' } })
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment }} onClose={vi.fn()} patients={[patient, other] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    )
    fireEvent.change(await screen.findByDisplayValue('Alérgica al látex'), { target: { value: 'Pidió factura' } })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Luis Prueba')

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2))
    expect(onUpdate.mock.calls[1][1]).toEqual({
      notes: 'Pidió factura', seen: [{ patient_id: 'p2', notes: 'Alérgica al látex' }],
    })
  })
})

describe('a treatment saved before the rules of today', () => {
  const old = { ...treatment, treatment_date: '2099-01-15', treatment_time: null } as unknown as Treatment

  it('takes a note without asking for the hour it never had', async () => {
    const onUpdate = vi.fn(async () => ({ ok: true }))
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment: old }} onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    )
    await screen.findByRole('dialog')

    fireEvent.change(document.getElementById('treatment-notes')!, { target: { value: 'Llamar antes' } })
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('t1', { notes: 'Llamar antes', seen: [{ patient_id: 'p1', notes: 'Alérgica al látex' }] }))
  })
})

describe('a treatment whose money was given back', () => {
  const refunded = {
    ...treatment, treatment_date: '2026-12-01', status: 'completed', is_refunded: true, pending_balance_cents: 50000,
    fixed_per_minute_cents: 500,
  } as unknown as Treatment
  const box = (name: string) => document.getElementById(`treatment-${name}`)

  it('says so, and only lets the person change what is not money', async () => {
    render(
      <TreatmentDialog
        target={{ kind: 'edit', treatment: refunded }} onClose={vi.fn()} patients={[patient] as never} services={[service] as never}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()}
      />
    )
    await screen.findByRole('dialog')

    expect(box('status')?.textContent).toBe('treatments.states.refunded')
    for (const name of ['status', 'sale_price', 'margin_pct']) expect(box(name)?.matches(':disabled')).toBe(true)
    for (const name of ['treatment_date', 'minutes', 'notes']) expect(box(name)?.matches(':disabled')).toBe(false)
    // Nobody owes a treatment that was given back
    expect(screen.queryByText('treatments.pendingBalance.title')).toBeNull()
  })
})

describe('the lists of the form', () => {
  const services = (priceCents: number) => [
    { id: 's1', name: 'Limpieza', est_minutes: 30, price_cents: priceCents },
    { id: 's2', name: 'Dado de baja', is_active: false },
  ]
  const field = (name: string) => document.getElementById(`treatment-${name}`) as HTMLInputElement
  const loadRelatedData = vi.fn(async () => ({ services: [] }))
  const dialog = (props: Partial<Parameters<typeof TreatmentDialog>[0]> = {}) => (
    <TreatmentDialog
      target={newOne} onClose={vi.fn()} patients={[patient] as never} services={services(123457) as never} loadingOptions={false}
      loadRelatedData={loadRelatedData} isAllowed={() => true} onCreate={vi.fn()} onUpdate={vi.fn()} {...props}
    />
  )
  const newOne = { kind: 'create', values: {} } as const
  beforeEach(() => loadRelatedData.mockClear())

  it('are asked for again each time it opens', async () => {
    const { rerender } = render(dialog())
    await screen.findByRole('dialog')
    expect(loadRelatedData).toHaveBeenCalledTimes(1)

    rerender(dialog({ target: null }))
    rerender(dialog({ target: { kind: 'create', values: {} } }))
    await waitFor(() => expect(loadRelatedData).toHaveBeenCalledTimes(2))
  })

  it('are not asked for twice when they are on their way', async () => {
    render(dialog({ loadingOptions: true }))
    await screen.findByRole('dialog')
    expect(loadRelatedData).not.toHaveBeenCalled()
  })

  it('put in the price of now, when the one that was chosen is of before', async () => {
    const { rerender } = render(dialog())
    fireEvent.click(await screen.findByRole('button', { name: 'Limpieza' }))
    expect(field('sale_price').value).toBe('1234.57')

    rerender(dialog({ services: services(150000) as never }))
    await waitFor(() => expect(field('sale_price').value).toBe('1500'))
  })

  it('leave alone the price that the person typed', async () => {
    const { rerender } = render(dialog())
    fireEvent.click(await screen.findByRole('button', { name: 'Limpieza' }))
    fireEvent.focus(field('sale_price'))
    fireEvent.change(field('sale_price'), { target: { value: '900' } })
    fireEvent.blur(field('sale_price'))

    rerender(dialog({ services: services(150000) as never }))
    await act(async () => {})
    expect(field('sale_price').value).toBe('900')
  })

  // Owing 1,234.57 of a price that went up by itself, the difference would count as already paid
  it('leave alone the price that was there when the person wrote what is owed', async () => {
    const done = { kind: 'create', values: { status: 'completed' } } as const
    const { rerender } = render(dialog({ target: done }))
    fireEvent.click(await screen.findByRole('button', { name: 'Limpieza' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'treatments.pendingBalance.hasPending' }))
    fireEvent.change(field('pending_balance'), { target: { value: '1234.57' } })

    rerender(dialog({ target: done, services: services(150000) as never }))
    await act(async () => {})
    expect(field('sale_price').value).toBe('1234.57')
  })

  it('tell apart two patients who are called the same', async () => {
    const twins = [{ ...patient, phone: '722 555 0101' }, { ...patient, id: 'p2', phone: '722 555 0102' }]
    const { rerender } = render(dialog({ patients: twins as never }))
    expect(await screen.findByRole('button', { name: 'Ana Prueba (722 555 0101)' })).toBeDefined()

    rerender(dialog({ patients: twins as never, target: { kind: 'edit', treatment } }))
    expect(screen.getAllByRole('button', { name: /Ana Prueba/ })).toHaveLength(2)
  })

  it('do not offer a service that is no longer given, except to who already had it', async () => {
    const { rerender } = render(dialog())
    await screen.findByRole('dialog')
    expect(screen.queryByRole('button', { name: 'Dado de baja' })).toBeNull()

    const old = { ...treatment, service_id: 's2', service: { id: 's2', name: 'Dado de baja' } } as unknown as Treatment
    rerender(dialog({ target: { kind: 'edit', treatment: old } }))
    expect(await screen.findByRole('button', { name: 'Dado de baja' })).toBeDefined()
  })

  it('say when they could not be brought, and let the person try again', async () => {
    render(dialog({ patients: [], optionsFailed: true }))
    expect((await screen.findByRole('alert')).textContent).toContain('treatments.errors.optionsNotUpdated')
    loadRelatedData.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'treatments.retry' }))
    expect(loadRelatedData).toHaveBeenCalledTimes(1)
  })
})

describe('a new treatment', () => {
  const openNew = (isAllowed: IsAllowed) => render(
    <TreatmentDialog
      target={{ kind: 'create', values: {} }} onClose={vi.fn()} clinicId="c1" patients={[]} services={[]} loadingOptions={false}
      loadRelatedData={vi.fn()} isAllowed={isAllowed} onCreate={vi.fn()} onUpdate={vi.fn()}
    />
  )

  it('lets the owner add the patient and the service that are missing', async () => {
    openNew(() => true)

    expect(await screen.findByRole('button', { name: 'patients.addPatient' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'services.addService' })).toBeDefined()
  })

  it('does not offer to add a service to whoever may not, like the doctor or the reception', async () => {
    openNew((permission) => permission !== 'services.create')

    expect(await screen.findByRole('button', { name: 'patients.addPatient' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'services.addService' })).toBeNull()
  })

  it('leads to what the clinic has not set up without losing what was written', async () => {
    const onCreate = vi.fn(async () => ({ ok: false, code: 'cost_per_minute_missing' as const }))
    // As soon as the browser can, which may be before the links are painted
    vi.stubGlobal('requestAnimationFrame', (paint: () => void) => { paint(); return 0 })
    const shown: string[] = []
    Element.prototype.scrollIntoView = function () { shown.push(this.id) }
    render(
      <TreatmentDialog
        target={{ kind: 'create', values: { patient_id: 'p1', service_id: 's1', sale_price: 500 } }} onClose={vi.fn()}
        patients={[patient] as never} services={[service] as never} loadingOptions={false}
        loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={onCreate} onUpdate={vi.fn()}
      />
    )
    fireEvent.click(await screen.findByRole('button', { name: 'common.save' }))

    const links = await screen.findAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/time', '/fixed-costs'])
    expect(links.map((link) => link.getAttribute('target'))).toEqual(['_blank', '_blank'])
    expect(shown).toEqual(['missing-setup'])
  })

  it('says why the patient was not added, and trying again is still the same patient', async () => {
    const showError = vi.spyOn(toast, 'error')
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    openNew(() => true)

    fireEvent.click(await screen.findByRole('button', { name: 'patients.addPatient' }))
    // After what the picker says on its own, so it is the one that can be read
    await waitFor(() => expect(showError.mock.calls.map(([message]) => message)).toEqual([
      'picker', 'treatments.errors.connectionLost',
    ]))

    fireEvent.click(screen.getByRole('button', { name: 'patients.addPatient' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const [first, second] = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)))
    expect(first).toEqual({ ...quickForm, clinic_id: 'c1', request_id: expect.any(String) })
    expect(second).toEqual(first)
  })
})
