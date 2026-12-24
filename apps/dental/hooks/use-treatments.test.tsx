import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import useSWR, { mutate, SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.fn(async () => undefined)
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }))

vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/patients/use-clinic-id', () => ({
  useClinicId: () => 'clinic-1',
  withClinic: (path: string, clinicId: string) => `${path}?clinicId=${clinicId}`,
}))
/** What the server answered for the list, if it did */
let listed: { items: object[]; response?: object } = { items: [] }
vi.mock('./use-swr-crud', () => ({
  useSwrCrud: () => ({ response: undefined, ...listed, loading: false, isValidating: false, refresh }),
}))

import type { TreatmentChanges } from '@/app/treatments/treatment-form-values'
import { useTreatments } from './use-treatments'

const fetchMock = vi.fn()
const answers = (status: number, body: unknown = {}) =>
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status }))
function saving<T>(change: (treatments: ReturnType<typeof useTreatments>) => Promise<T>) {
  const { result } = renderHook(() => useTreatments({ autoLoad: false }))
  return act(() => change(result.current))
}

beforeEach(() => {
  vi.clearAllMocks()
  listed = { items: [] }
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the totals of the list', () => {
  const done = { id: 't1', status: 'completed', price_cents: 100000, pending_balance_cents: 0 }
  const totals = () => renderHook(() => useTreatments({ autoLoad: false })).result.current

  it('are not made up with the rows of the page when the server leaves them out', () => {
    listed = { items: [done], response: { pagination: { total: 1 }, overallSummary: { pendingBalanceCents: 0 } } }
    expect(totals()).toMatchObject({ filteredSummary: undefined, summary: { pendingBalanceCents: 0 } })
  })

  it('are worked out here for a list that comes without pages', () => {
    listed = { items: [done], response: { data: [done] } }
    expect(totals().filteredSummary).toMatchObject({ totalRevenue: 100000, totalTreatments: 1 })
  })
})

describe('what the form offers', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>
  )
  let lists: Record<string, unknown>

  beforeEach(() => {
    lists = { '/api/patients': { data: [{ id: 'p1' }] }, '/api/services': [{ id: 's1' }] }
    fetchMock.mockImplementation(async (url: string) => {
      const list = lists[url.split('?')[0]]
      return new Response(JSON.stringify(list ?? {}), { status: list ? 200 : 500 })
    })
  })

  it('reads the patients and the services, each one in the shape its route answers with', async () => {
    const { result } = renderHook(() => useTreatments(), { wrapper })

    await waitFor(() => expect(result.current.patients).toEqual([{ id: 'p1' }]))
    await waitFor(() => expect(result.current.services).toEqual([{ id: 's1' }]))
    expect(result.current.optionsFailed).toBe(false)
  })

  it('brings again who was added from another computer', async () => {
    const { result } = renderHook(() => useTreatments(), { wrapper })
    await waitFor(() => expect(result.current.patients).toHaveLength(1))

    lists = { '/api/patients': { data: [{ id: 'p1' }, { id: 'p2' }] }, '/api/services': [{ id: 's1', price_cents: 150000 }] }
    let latest: Awaited<ReturnType<typeof result.current.loadRelatedData>> | undefined
    await act(async () => { latest = await result.current.loadRelatedData() })

    expect(latest?.services).toEqual([{ id: 's1', price_cents: 150000 }])
    expect(result.current.patients).toHaveLength(2)
    expect(result.current.services).toEqual([{ id: 's1', price_cents: 150000 }])
  })

  it('keeps the lists that were there when they cannot be read again, and says it', async () => {
    const { result } = renderHook(() => useTreatments(), { wrapper })
    await waitFor(() => expect(result.current.services).toHaveLength(1))
    const { '/api/services': services, ...others } = lists

    lists = others
    await act(async () => { await result.current.loadRelatedData() })
    expect(result.current.services).toHaveLength(1)
    expect(result.current.optionsFailed).toBe(true)

    lists = { ...others, '/api/services': services }
    await act(async () => { await result.current.loadRelatedData() })
    expect(result.current.optionsFailed).toBe(false)
  })
})

describe('saving a treatment', () => {
  it('sends the balance on screen with each payment', async () => {
    answers(200, { data: {} })

    await saving((treatments) => treatments.registerPayment('t1', { amountCents: 25000, creditCents: 0, balanceCents: 60000 }))

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/treatments/t1/payment?clinicId=clinic-1')
    expect(JSON.parse(options.body)).toEqual({
      clinic_id: 'clinic-1',
      amount_cents: 25000,
      expected_balance_cents: 60000,
    })
  })

  it('sends what is paid with the credit, and knows its own payment when its answer got lost', async () => {
    const { result } = renderHook(() => useTreatments({ autoLoad: false }))
    const pay = () => act(() => result.current.registerPayment('t1', { amountCents: 10000, creditCents: 25000, balanceCents: 60000 }))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await pay()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      amount_cents: 10000, credit_cents: 25000, expected_balance_cents: 60000,
    })
    answers(409, { code: 'balance_changed', balance_cents: 25000, price_cents: 60000 })
    expect(await pay()).toEqual({ ok: true })

    answers(409, { code: 'not_enough_credit', credit_cents: 5000 })
    expect(await pay()).toMatchObject({ ok: false, code: 'not_enough_credit' })
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('notEnoughCredit'))
  })

  it('is done when the server says so, and the list on screen already shows it', async () => {
    const address = '/api/treatments?clinicId=clinic-1&page=0'
    const listed = { id: 't1', patient_id: 'p1', patient: { first_name: 'Eva' }, status: 'completed', minutes: 30 }
    const screen = renderHook(() => useSWR(address).data).result
    await act(() => mutate(address, { data: [listed, { id: 't2' }], pagination: { total: 2 } }, { revalidate: false }))
    refresh.mockReturnValue(new Promise(() => undefined))

    // The database says scheduled where the screens say pending
    answers(200, { data: { id: 't1', patient_id: 'p2', status: 'scheduled', duration_minutes: 45 } })
    await saving((treatments) => treatments.updateTreatment('t1', { patient_id: 'p2', minutes: 45 }))
    answers(200, { message: 'deleted' })
    await saving((treatments) => treatments.deleteTreatment('t2'))

    expect(screen.current.pagination).toEqual({ total: 2 })
    expect(screen.current.data).toHaveLength(1)
    expect(screen.current.data[0]).toMatchObject({ id: 't1', patient_id: 'p2', status: 'pending', minutes: 45 })
    expect(screen.current.data[0].patient).toBeUndefined()
    expect(refresh).toHaveBeenCalledTimes(2)
  }, 2000)

  it('says which prescriptions stayed with the patient of before, and nothing when there are none', async () => {
    answers(200, { data: { id: 't1' } })
    await saving((treatments) => treatments.updateTreatment('t1', { patient_id: 'p2' }))
    expect(toast.info).not.toHaveBeenCalled()

    answers(200, { data: { id: 't1' }, released_prescriptions: ['2026-00007', '2026-00009'] })
    await saving((treatments) => treatments.updateTreatment('t1', { patient_id: 'p2' }))
    expect(toast.success).toHaveBeenCalledTimes(2)
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('prescriptionsStay'), expect.anything())
  })

  it('brings the list again when the connection is lost, because it may have been saved', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const result = await saving((treatments) => treatments.registerPayment('t1', { amountCents: 25000, creditCents: 0, balanceCents: 60000 }))

    expect(result).toEqual({ ok: false, isLost: true })
    expect(refresh).toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('connectionLost'))
  })

  it('knows that a payment was saved when it is sent again after its answer got lost', async () => {
    const { result } = renderHook(() => useTreatments({ autoLoad: false }))
    const pay = (amountCents: number) => act(() => result.current.registerPayment('t1', { amountCents, creditCents: 0, balanceCents: 60000 }))
    const loseAnswer = () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const leaves = (balance_cents: number) => answers(409, { code: 'balance_changed', balance_cents, price_cents: 60000 })

    loseAnswer()
    await pay(25000)
    leaves(35000)
    expect(await pay(25000)).toEqual({ ok: true })
    expect(toast.success).toHaveBeenCalledTimes(1)

    // The same answer, when nothing got lost or for another amount, is about what somebody else charged
    expect(await pay(25000)).toMatchObject({ ok: false, code: 'balance_changed', current: { balanceCents: 35000 } })
    loseAnswer()
    await pay(25000)
    expect(await pay(10000)).toMatchObject({ ok: false, code: 'balance_changed' })
    loseAnswer()
    await pay(25000)
    leaves(50000)
    expect(await pay(25000)).toMatchObject({ ok: false, code: 'balance_changed' })
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  describe('sending a change again after its answer got lost', () => {
    const money = { price_cents: 60000, balance_cents: 45000, credit_left_cents: 0 }
    const open = { ...money, status: 'pending' as const }
    const cancelled = { ...money, status: 'cancelled' as const }
    /** The second try of the same change, when the server says that it is like this now */
    const again = async (changes: TreatmentChanges, now: object) => {
      const { result } = renderHook(() => useTreatments({ autoLoad: false }))
      const send = () => act(() => result.current.updateTreatment('t1', changes))
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      expect(await send()).toMatchObject({ isLost: true })
      answers(409, { price_cents: 60000, balance_cents: 0, ...now })
      return { second: await send(), third: await send() }
    }

    it.each([
      ['one', open, { code: 'balance_changed' }, { isFinal: false, current: { priceCents: 60000, balanceCents: 0 } }],
      ['a cancelled one', cancelled, { code: 'changed_state', status: 'completed' }, { isFinal: true }],
    ])('knows that %s was completed and charged', async (_name, onScreen, now, refused) => {
      const { second, third } = await again({ status: 'completed', pending_balance_cents: 0, expected_money: [onScreen] }, now)
      expect(second).toEqual({ ok: true })
      expect(toast.success).toHaveBeenCalledWith('treatments.complete.charged')
      // When nothing got lost, somebody else did it
      expect(third).toMatchObject({ ok: false, code: now.code, ...refused })
    })

    it.each([
      ['completed and left owed', { status: 'completed', balance_cents: 45000 }, true],
      ['opened again by somebody else, and not completed', { status: 'scheduled', balance_cents: 45000 }, false],
      ['completed by somebody else, who charged a part', { status: 'completed', balance_cents: 10000 }, false],
      ['completed by somebody else, with another price', { status: 'completed', balance_cents: 45000, price_cents: 50000 }, false],
    ])('knows whether a cancelled one was %s', async (_name, now, ok) => {
      const { second } = await again({ status: 'completed', expected_money: [cancelled] }, { code: 'changed_state', ...now })
      expect(second).toMatchObject({ ok })
    })

    // The server recognizes these ones, so when it refuses them they are not what was saved
    it.each([
      ['what was left in favor of the patient', { status: 'cancelled', money_answer: 'credit' }, { code: 'changed_state', status: 'cancelled', balance_cents: 45000 }],
      ['what was over with a lower price', { price_cents: 50000, pending_balance_cents: 0, money_answer: 'credit' }, { code: 'balance_changed', price_cents: 50000 }],
      ['the credit that pays it', { status: 'completed', pending_balance_cents: 0, credit_cents: 20000 }, { code: 'balance_changed' }],
    ] as const)('does not take what somebody else did for %s', async (_name, changes, now) => {
      const { second } = await again({ ...changes, expected_money: [open] }, now)
      expect(second).toMatchObject({ ok: false, code: now.code })
    })
  })

  it('tells apart what trying again would not change', async () => {
    const pay = () => saving((treatments) => treatments.registerPayment('t1', { amountCents: 25000, creditCents: 0, balanceCents: 60000 }))

    answers(409, { code: 'payment_not_allowed' })
    expect(await pay()).toMatchObject({ ok: false, isFinal: true })
    answers(404, { error: 'Treatment not found' })
    expect(await pay()).toMatchObject({ ok: false, isFinal: true })
    expect(toast.error).toHaveBeenLastCalledWith('treatments.errors.treatmentNotFound')

    answers(409, { code: 'balance_changed', balance_cents: 100, price_cents: 60000 })
    expect(await pay()).toMatchObject({ ok: false, isFinal: false })
    answers(500, {})
    expect(await pay()).toMatchObject({ ok: false, isFinal: false })
  })

  it('does not know whether it was saved when the server breaks halfway, so it can recognize it later', async () => {
    const { result } = renderHook(() => useTreatments({ autoLoad: false }))
    const pay = () => act(() => result.current.registerPayment('t1', { amountCents: 25000, creditCents: 0, balanceCents: 60000 }))

    answers(500, {})
    expect(await pay()).toMatchObject({ ok: false, isLost: true })
    answers(409, { code: 'balance_changed', balance_cents: 35000, price_cents: 60000 })
    expect(await pay()).toEqual({ ok: true })
    expect(await pay()).toMatchObject({ ok: false, isLost: false })
  })

  it('brings what the notes say now when somebody else changed them', async () => {
    answers(409, { code: 'changed_meanwhile', changed: { notes: 'Alergia' } })

    expect(await saving((treatments) => treatments.updateTreatment('t1', { notes: 'Otra', seen: [{ notes: '' }] })))
      .toMatchObject({ ok: false, changed: { notes: 'Alergia' } })
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.changedMeanwhile')
  })

  it('sends with a refund what the window says that is given back, and brings what was paid since', async () => {
    answers(409, { code: 'paid_changed', price_cents: 60000, balance_cents: 10000 })

    const result = await saving((treatments) => treatments.refundTreatment('t1', 'No quedó conforme', 30000))

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/treatments/t1/refund?clinicId=clinic-1')
    expect(JSON.parse(options.body)).toEqual({
      clinic_id: 'clinic-1', refund_reason: 'No quedó conforme', expected_paid_cents: 30000,
    })
    expect(result).toMatchObject({ ok: false, isFinal: false, current: { priceCents: 60000, balanceCents: 10000 } })
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.paidChanged')
  })

  it.each([
    ['money_answer_required', { paid_cents: 40000 }, undefined],
    ['credit_used', { left_cents: 60000, credit_cents: 10000 }, { leftCents: 60000, availableCents: 10000 }],
  ])('leaves the words to the window that asks, and brings what it needs: %s', async (code, extra, credit) => {
    answers(409, { code, price_cents: 60000, balance_cents: 20000, ...extra })
    const result = await saving((treatments) => treatments.updateTreatment('t1', { status: 'cancelled' }))
    expect(result).toMatchObject({ ok: false, code, current: { priceCents: 60000, balanceCents: 20000 } })
    expect(result.credit).toEqual(credit)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['refunding it', (treatments: ReturnType<typeof useTreatments>) => treatments.refundTreatment('t1', 'Error', 60000)],
    ['cancelling it', (treatments: ReturnType<typeof useTreatments>) =>
      treatments.updateTreatment('t1', { status: 'cancelled', money_answer: 'returned', refund_reason: 'Error' })],
  ])('knows that it was refunded when the answer to %s got lost', async (_name, refund) => {
    const { result } = renderHook(() => useTreatments({ autoLoad: false }))
    answers(400, { code: 'ALREADY_REFUNDED' })
    expect(await act(() => refund(result.current))).toMatchObject({ ok: false, isFinal: true })

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await act(() => refund(result.current))).toMatchObject({ isLost: true })
    expect(await act(() => refund(result.current))).toEqual({ ok: true })
  })

  it('says that it is gone when somebody deleted what was being refunded', async () => {
    answers(404, { error: 'Treatment not found', code: 'NOT_FOUND' })

    expect(await saving((treatments) => treatments.refundTreatment('t1', 'Error', 30000))).toMatchObject({ isFinal: true })
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.treatmentNotFound')
  })

  it('takes as deleted what is not there anymore', async () => {
    answers(404, { error: 'Treatment not found' })

    const result = await saving((treatments) => treatments.deleteTreatment('t1'))

    expect(result).toEqual({ ok: true })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does not hide that a treatment to edit is gone', async () => {
    answers(404, { error: 'Treatment not found' })

    const result = await saving((treatments) => treatments.updateTreatment('t1', { notes: 'x' }))

    expect(result).toMatchObject({ ok: false })
    expect(toast.error).toHaveBeenCalled()
  })
})
