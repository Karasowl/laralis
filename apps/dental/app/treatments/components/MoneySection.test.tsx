import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { TreatmentDialog, type TreatmentDialogTarget } from './TreatmentDialog'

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

// 2,500.00 with 500.00 already paid
const resin = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
  service: { id: 's1', name: 'Resina' }, status: 'pending', treatment_date: '2026-03-10', treatment_time: '10:00',
  minutes: 45, margin_pct: 60, price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
} as unknown as Treatment
const isNew: TreatmentDialogTarget = { kind: 'create', values: { patient_id: 'p1', service_id: 's1', sale_price: 2500 } }

const open = async (target: TreatmentDialogTarget) => {
  const onCreate = vi.fn(async (_payload: object) => ({ ok: true }))
  const onUpdate = vi.fn(async (_id: string, _changes: object) => ({ ok: true }))
  render(
    <TreatmentDialog
      target={target} onClose={vi.fn()} patients={[resin.patient!]} services={[resin.service!]} loadingOptions={false}
      loadRelatedData={vi.fn()} isAllowed={(permission) => permission !== 'treatments.mark_paid'}
      onCreate={onCreate} onUpdate={onUpdate}
    />
  )
  await screen.findByRole('dialog')
  return { onCreate, onUpdate }
}
const setState = (state: string) => fireEvent.change(screen.getByLabelText('state'), { target: { value: state } })
const type = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } })
const save = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'common.save' })) })
const says = (text: string) => expect(screen.getByText(text)).toBeDefined()

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ conflicts: [] }))))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => vi.unstubAllGlobals())

describe('the form of who may not charge', () => {
  it.each(['pending', 'completed'])('creates one that is %s owing everything, and says so', async (state) => {
    const { onCreate } = await open(isNew)
    setState(state)
    expect(document.getElementById('treatment-paid')).toBeNull()
    expect(document.getElementById('has-pending-balance')).toBeNull()
    says('owed $2,500.00 1 $2,500.00 someoneCharges')

    await save()
    expect(onCreate.mock.calls[0][0]).toMatchObject({ status: state, pending_balance_cents: 250000, amount_paid_cents: 0 })
  })

  it('says it of all of them when there are several', async () => {
    await open(isNew)
    type('treatment-quantity', '3')
    says('owedEach $2,500.00 3 $7,500.00 someoneCharges')
  })

  it('says what is left of one that has something paid, and it follows the price', async () => {
    const { onUpdate } = await open({ kind: 'edit', treatment: resin })
    says('owed $2,000.00 1 $2,000.00 someoneCharges')
    type('treatment-sale_price', '3000')
    says('owed $2,500.00 1 $2,500.00 someoneCharges')

    await save()
    expect(onUpdate.mock.calls[0][1]).toMatchObject({ price_cents: 300000, pending_balance_cents: 250000 })
  })

  it('says that one is paid', async () => {
    await open({ kind: 'edit', treatment: { ...resin, status: 'completed', amount_paid_cents: 250000, pending_balance_cents: 0 } })
    says('nothingOwed')
  })

  it('says that a cancelled one comes back owing everything, and that the credit stays', async () => {
    const cancelled = { ...resin, status: 'cancelled', amount_paid_cents: 0, pending_balance_cents: 250000, credit_left_cents: 50000 }
    await open({ kind: 'edit', treatment: cancelled as Treatment })
    expect(screen.queryByText(/owed/)).toBeNull()
    setState('pending')
    says('owed $2,500.00 1 $2,500.00 creditStays $500.00 someoneCharges')
  })
})
