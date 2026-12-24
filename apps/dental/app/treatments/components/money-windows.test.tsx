import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import type { TreatmentChanges } from '../treatment-form-values'
import { stored } from '@/tests/helpers/convex-on-tables'
import { ChangeWindows } from './ChangeWindows'
import { TreatmentDialog } from './TreatmentDialog'
import { useStatusChange } from './use-status-change'

// The windows that move money with the real route behind them, so what is on screen and what is saved are tested together

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'c1', userId: 'u1' }) }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: async () => null }))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/google-calendar', () => ({}))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true, shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/client', async () => (await import('@/tests/helpers/convex-on-tables')).convexClient)
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/convex-on-tables')).convexServer)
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

import { PUT } from '@/app/api/treatments/[id]/route'

const ANA = '77777777-7777-4777-8777-777777777777'
const SERVICE = '88888888-8888-4888-8888-888888888888'
const row = () => stored.treatments[0]
const seen = () => ({
  ...row(), status: row().status === 'scheduled' ? 'pending' : row().status,
  patient: { id: ANA, first_name: 'Ana', last_name: 'Prueba' }, service: { id: SERVICE, name: 'Resina' },
}) as unknown as Treatment
const credit = () => stored.patient_credits.reduce((total, { amount_cents }) => total + amount_cents, 0)
/** What the clinic has received from the patient, as it is written: what is paid and what is in favor */
const written = () => row().price_cents - row().pending_balance_cents + credit()
const movement = (id: string, kind: string, amount_cents: number, treatment_id = 't1') =>
  ({ id, clinic_id: 'c1', patient_id: ANA, treatment_id, kind, amount_cents, created_at: '2026-03-01T00:00:00Z' })

const put = (body: object) =>
  PUT(new NextRequest('http://localhost/api/treatments/t1', { method: 'PUT', body: JSON.stringify(body) }), { params: { id: 't1' } })
/** Somebody else, in another computer */
const theOther = async (body: object) => expect((await put(body)).status).toBe(200)

/** What the server answered to each change of the windows */
let answers: string[] = []
const FINAL = ['changed_state', 'payment_not_allowed', 'ALREADY_REFUNDED']
const saving = ({ losesFirst = false, onSaved = () => {} } = {}) => async (_id: string, changes: TreatmentChanges): Promise<SaveResult> => {
  const response = await put(changes)
  const { data, code, price_cents, balance_cents } = await response.json()
  answers.push(response.ok ? 'saved' : code)
  onSaved()
  if (losesFirst && answers.length === 1) return { ok: false, isLost: true }
  if (response.ok) return { ok: true, saved: data }
  const isMoney = code === 'balance_changed'
  return { ok: false, code, isFinal: FINAL.includes(code), ...(isMoney && { current: { priceCents: price_cents, balanceCents: balance_cents } }) }
}

const OwnMemory = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
)
/** A person reads the window before answering it */
const press = (name: string | RegExp) => act(async () => {
  vi.setSystemTime(Date.now() + 1000)
  const buttons = screen.getAllByRole('button', { name })
  fireEvent.click(buttons[buttons.length - 1])
})
const question = async () => within(await screen.findByRole('dialog', { name: 'title' }))
const isAnswered = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'title' })).toBeNull())
const type = async (label: string, value: string) =>
  fireEvent.change((await question()).getByLabelText(label), { target: { value } })
const say = async (answer: 'credit' | 'returned') => {
  await question()
  await press(new RegExp(`^${answer} `))
  const reason = (await question()).queryByRole('textbox')
  if (reason) fireEvent.change(reason, { target: { value: 'Descuento' } })
}

const openForm = async (onUpdate = saving()) => {
  render(
    <OwnMemory>
      <TreatmentDialog
        target={{ kind: 'edit', treatment: seen() }} onClose={vi.fn()} patients={[seen().patient!]} services={[seen().service!]}
        loadingOptions={false} loadRelatedData={vi.fn()} isAllowed={() => true} onCreate={vi.fn()} onUpdate={onUpdate}
      />
    </OwnMemory>
  )
  await screen.findByRole('dialog')
}
const setState = (value: string) => fireEvent.change(screen.getByLabelText('state'), { target: { value } })
const write = (name: string, value: string) =>
  fireEvent.change(document.getElementById(`treatment-${name}`)!, { target: { value } })

/** The list, which is read again after each change of this person, and not when somebody else changes it */
const openList = (to: Treatment['status'], options: { losesFirst?: boolean } = {}) => {
  const List = () => {
    const [treatments, setTreatments] = useState([seen()])
    const [onUpdate] = useState(() => saving({ ...options, onSaved: () => setTreatments([seen()]) }))
    const { changeStatus, asking, answer, stopAsking } = useStatusChange({ treatments, canCharge: true, onUpdate })
    return (
      <>
        <button onClick={() => void changeStatus(treatments[0], to)}>change</button>
        <ChangeWindows asking={asking} onClose={stopAsking} onAnswer={answer} />
      </>
    )
  }
  render(<OwnMemory><List /></OwnMemory>)
}

const paid = { status: 'completed', amount_paid_cents: 100000, pending_balance_cents: 0, is_paid: true }
/** It left 300.00 in favor of the patient */
const cancelled = { status: 'cancelled', credit_left_cents: 30000 }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  answers = []
  for (const table of Object.keys(stored)) delete stored[table]
  stored.patients = [{ id: ANA, clinic_id: 'c1' }]
  stored.services = [{ id: SERVICE, clinic_id: 'c1', price_cents: 100000 }]
  // An appointment of 1,000.00 that nobody has paid
  stored.treatments = [{
    id: 't1', clinic_id: 'c1', patient_id: ANA, service_id: SERVICE, duration_minutes: 60, minutes: 60, margin_pct: 60, status: 'scheduled',
    treatment_date: '2026-03-10', treatment_time: '09:00', price_cents: 100000, amount_paid_cents: 0, pending_balance_cents: 100000, is_paid: false,
  }]
  stored.patient_credits = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
    String(url).includes('/credit') ? { data: { balance_cents: credit(), movements: [] } } : { conflicts: [] }
  ))))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the first try was saved, its answer got lost, and the second one says something else', () => {
  it('does not use the credit twice, and goes on with what was saved', async () => {
    stored.patient_credits = [movement('m0', 'cancelled', 50000, 'old')]
    await openForm(saving({ losesFirst: true }))
    setState('completed')
    await press('common.save')
    fireEvent.click(await (await question()).findByLabelText('useCredit $500.00'))
    await type('creditAmount', '200')
    await type('paysNow', '0')
    await press('charge')
    await type('paysNow', '800')
    await press('charge')
    expect(answers).toEqual(['saved', 'balance_changed'])
    expect(credit()).toBe(30000)

    // The window says now that 800.00 are owed
    await type('paymentAmount', '800')
    await press('charge')
    expect(row()).toMatchObject({ amount_paid_cents: 100000, pending_balance_cents: 0, credit_used_cents: 20000 })
    expect(credit()).toBe(30000)
  })

  it('does not leave as paid what they say that is owed', async () => {
    await openForm(saving({ losesFirst: true }))
    setState('completed')
    await press('common.save')
    await question()
    await press('charge')
    await press('leaveOwed')
    expect(answers).toEqual(['saved', 'balance_changed'])
  })

  it('does not say that it saved another answer about a lower price', async () => {
    Object.assign(row(), paid)
    await openForm(saving({ losesFirst: true }))
    write('sale_price', '800')
    await press('common.save')
    await say('credit')
    await press('save')
    await say('returned')
    await press('save')
    expect(answers).toEqual(['saved', 'balance_changed'])
    expect(credit()).toBe(20000)
  })

  it.each([['credit', 'returned', 100000], ['returned', 'credit', 0]] as const)(
    'does not say that it cancelled with another answer: %s, then %s',
    async (first, second, left) => {
      // All of it was paid ahead
      Object.assign(row(), { ...paid, status: 'scheduled' })
      openList('cancelled', { losesFirst: true })
      await press('change')
      await say(first)
      await press('cancel')
      // The list already says that it is cancelled, and the window still talks about the money that it asked for
      expect((await question()).getByText('paid $1,000.00')).toBeDefined()
      await say(second)
      await press('cancel')

      expect(answers).toEqual(['saved', 'changed_state'])
      expect(credit()).toBe(left)
      await isAnswered()
    }
  )
})

describe('somebody else cancels it, or opens it again, while it is on screen', () => {
  it('does not take what it left in favor on top of what is charged', async () => {
    Object.assign(row(), { amount_paid_cents: 50000, pending_balance_cents: 50000 })
    await openForm()
    await theOther({ status: 'cancelled', money_answer: 'credit' })
    setState('completed')
    await press('common.save')
    await question()
    await press('charge')

    expect(answers).toEqual(['changed_state'])
    expect(written()).toBe(50000)
    await isAnswered()
    // Whatever they try next, until they open it again
    await press('common.save')
    await question()
    await press('leaveOwed')
    expect(row()).toMatchObject({ status: 'cancelled', credit_left_cents: 50000 })
  })

  it('does not erase what the other person charged', async () => {
    Object.assign(row(), cancelled)
    stored.patient_credits = [movement('m1', 'cancelled', 30000)]
    await openForm()
    await theOther({ status: 'completed', pending_balance_cents: 20000 })
    setState('completed')
    await press('common.save')
    await question()
    await press('charge')

    expect(answers).toEqual(['changed_state'])
    expect(row()).toMatchObject({ amount_paid_cents: 80000, pending_balance_cents: 20000 })
  })

  it('does not write as paid a credit that was used in something else', async () => {
    Object.assign(row(), cancelled)
    stored.patient_credits = [movement('m1', 'cancelled', 30000), movement('m2', 'used', -30000, 'other')]
    openList('completed')
    await theOther({ status: 'pending', without_credit: true })
    await press('change')
    await question()
    await press('charge')
    expect(answers).toEqual(['changed_state'])
    expect(written()).toBe(0)

    // The list was read again, and the window asks for all of it
    await isAnswered()
    await press('change')
    expect(((await question()).getByLabelText('paymentAmount') as HTMLInputElement).value).toBe('1000')
    await press('charge')
    expect(written()).toBe(100000)
  })

  it('knows when what it left is not what it left before', async () => {
    Object.assign(row(), cancelled)
    stored.patient_credits = [movement('m1', 'cancelled', 30000)]
    openList('completed')
    await theOther({ status: 'pending', pending_balance_cents: 50000 })
    await theOther({ status: 'cancelled', money_answer: 'credit' })
    expect(credit()).toBe(50000)
    await press('change')
    await question()
    await press('charge')

    expect(answers).toEqual(['changed_state'])
    expect(written()).toBe(50000)
  })

  it('does not say that it saved the deposit of one that is cancelled now', async () => {
    await openForm()
    await theOther({ status: 'cancelled' })
    write('paid', '500')
    await press('common.save')
    expect(answers).toEqual(['changed_state'])

    // Nor to a screen of before, that does not say how it was
    expect(await (await put({ pending_balance_cents: 50000, expected_money: [{ price_cents: 100000, balance_cents: 100000 }] })).json())
      .toMatchObject({ code: 'payment_not_allowed' })
    expect(row()).toMatchObject({ status: 'cancelled', amount_paid_cents: 0 })
  })
})
