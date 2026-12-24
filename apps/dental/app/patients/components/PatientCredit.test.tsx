import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PatientCredit as Credit } from '@/lib/patients/patient-credit'
import { usePatientCredit } from '@/lib/patients/use-patient-credit'
import { GiveBackDialog } from './GiveBackDialog'
import { PatientCredit } from './PatientCredit'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string, values?: object) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
}))
let isAllowed = true
vi.mock('@/lib/patients/use-allowed', () => ({ useAllowed: () => () => isAllowed }))

const cancelled = {
  id: 'm1', amount_cents: 100000, kind: 'cancelled', note: null, created_at: '2026-06-10T18:00:00.000Z',
  treatment: { date: '2026-06-09', service: 'Limpieza' },
} as const
const used = {
  id: 'm2', amount_cents: -60000, kind: 'used', note: null, created_at: '2026-06-10T19:00:00.000Z',
  treatment: { date: '2026-06-10', service: 'Corona' },
} as const

let credit: Credit
let send: ReturnType<typeof vi.fn>

beforeEach(() => {
  isAllowed = true
  vi.clearAllMocks()
  credit = { balance_cents: 40000, movements: [used, cancelled] }
  send = vi.fn(async () => new Response(JSON.stringify({ data: credit })))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) =>
    options?.method === 'POST' ? send(url, JSON.parse(String(options.body))) : new Response(JSON.stringify({ data: credit }))))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Section() {
  return <PatientCredit credit={usePatientCredit('ana')} />
}
/** Each test remembers only its own */
const openRecord = () => render(
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><Section /></SWRConfig>
)
const show = () => {
  openRecord()
  return screen.findByTestId('patient-credit')
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getAllByRole('button', { name }).at(-1)!) })
const openWindow = async () => {
  await show()
  await press('giveBack')
  await screen.findByRole('dialog')
  return screen.getByLabelText(/^amount/) as HTMLInputElement
}

describe('the credit of the record', () => {
  it('says how much there is, and how it got there', async () => {
    const section = within(await show())
    expect(section.getByText('$400.00')).toBeDefined()
    expect(section.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'kinds.usedCorona, 10 jun 2026-$600.0010 jun 2026',
      'kinds.cancelledLimpieza, 9 jun 2026+$1,000.0010 jun 2026',
    ])
  })

  it('is not there for who never had any', async () => {
    credit = { balance_cents: 0, movements: [] }
    openRecord()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByTestId('patient-credit')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says that it could not be read, and can be tried again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    openRecord()
    expect((await screen.findByRole('alert')).textContent).toContain('loadFailed')

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: credit }))))
    await press('treatments.retry')
    expect(await screen.findByTestId('patient-credit')).toBeDefined()
  })

  it.each([
    ['who may not charge', () => { isAllowed = false }],
    ['one that has nothing left', () => { credit = { ...credit, balance_cents: 0 } }],
  ])('does not offer to give it back to %s', async (_name, prepare) => {
    prepare()
    await show()
    expect(screen.queryByRole('button', { name: 'giveBack' })).toBeNull()
  })
})

describe('giving it back', () => {
  it('starts with everything there is', async () => {
    const amount = await openWindow()
    expect(amount.value).toBe('400')
    await press('giveBack')

    expect(send).toHaveBeenCalledWith('/api/patients/ana/credit', {
      amount_cents: 40000, expected_balance_cents: 40000, request_id: expect.any(String),
    })
    expect(toast.success).toHaveBeenCalledWith('givenBack $400.00')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('takes a part, never more than there is', async () => {
    const amount = await openWindow()
    fireEvent.change(amount, { target: { value: '400.01' } })
    await press('giveBack')
    expect(screen.getByText('exceeds $400.00')).toBeDefined()
    fireEvent.change(amount, { target: { value: '' } })
    await press('giveBack')
    expect(screen.getByText('amountRequired')).toBeDefined()
    expect(send).not.toHaveBeenCalled()

    fireEvent.change(amount, { target: { value: '150.50' } })
    await press('giveBack')
    expect(send.mock.calls[0][1]).toMatchObject({ amount_cents: 15050, expected_balance_cents: 40000 })
  })

  it('is the same one when its answer got lost and it is sent again', async () => {
    send.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await openWindow()
    await press('giveBack')
    expect(toast.error).toHaveBeenCalledWith('treatments.errors.connectionLost')
    expect(screen.queryByRole('dialog')).not.toBeNull()

    await press('giveBack')
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0])
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('is not sent again by a second click while the window is on its way out', async () => {
    const giveBack = vi.fn(async () => ({ ok: true }))
    const onClose = vi.fn()
    render(<GiveBackDialog open onClose={onClose} balanceCents={40000} onGiveBack={giveBack} />)
    await press('giveBack')
    expect(onClose).toHaveBeenCalledTimes(1)

    await press('giveBack')
    expect(giveBack).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('is done when what is on screen already says it', async () => {
    send.mockImplementationOnce(async () => {
      credit = { balance_cents: 25000, movements: credit.movements }
      throw new TypeError('Failed to fetch')
    })
    const amount = await openWindow()
    fireEvent.change(amount, { target: { value: '150' } })
    await press('giveBack')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith('givenBack $150.00')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('stays open with what there is now when somebody used it meanwhile', async () => {
    send.mockImplementationOnce(async () => {
      credit = { balance_cents: 10000, movements: credit.movements }
      return new Response(JSON.stringify({ code: 'credit_changed', credit_cents: 10000 }), { status: 409 })
    })
    await openWindow()
    await press('giveBack')
    expect(toast.error).toHaveBeenCalledWith('patients.credit.changed $100.00')
    expect(await screen.findByText('exceeds $100.00')).toBeDefined()
  })
})
