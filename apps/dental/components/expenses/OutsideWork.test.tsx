import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useOutsideQuestion } from '@/hooks/use-outside-work'
import { OutsideWorkDialog } from './OutsideWorkDialog'
import { OutsideWorkNotice } from './OutsideWorkNotice'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

const line = (treatment: string, cents: number, changes: object = {}) => ({
  treatment_id: treatment, supply_id: 'endo', service_id: 'root', patient_id: 'ana', name: 'Endodoncia', date: '2026-10-05',
  expected_cents: 200_000, missing_cents: cents, is_charged: true, service_name: 'Conducto', patient_name: 'Ana Prueba', ...changes,
})
const two = [line('t1', 200_000), line('t2', 150_000)]

const told = vi.hoisted(() => [] as string[])
vi.mock('sonner', () => ({
  toast: Object.fromEntries(['success', 'info', 'error'].map((kind) => [kind, (text: string) => told.push(`${kind}: ${text}`)])),
}))

let sent: Array<{ items: object[] }>
let asked: string[]
let answer: () => Response
beforeEach(() => {
  // The browser of the tests does not have it
  Element.prototype.scrollIntoView = vi.fn()
  sent = []
  asked = []
  told.length = 0
  answer = () => Response.json({ data: { created: 1, already: 0, gone: 0, total_cents: 100 } }, { status: 201 })
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      sent.push(JSON.parse(String(init.body)))
      return answer()
    }
    asked.push(address)
    return Response.json({ data: { items: two, total_cents: 350_000 } })
  }))
})
const Own = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
const amounts = () => screen.getAllByRole('spinbutton') as HTMLInputElement[]
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

describe('the window that writes down what was paid', () => {
  it('asks for one treatment and saves what the person corrects', async () => {
    const onClose = vi.fn()
    render(<OutsideWorkDialog clinicId="c1" items={[two[0]]} isQuestion onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'question' })).toBeTruthy()
    expect(amounts()[0].value).toBe('2000')

    fireEvent.change(amounts()[0], { target: { value: '1800.5' } })
    await press('yes')
    expect(sent).toEqual([{ clinic_id: 'c1', items: [{ treatment_id: 't1', supply_id: 'endo', amount_cents: 180_050 }] }])
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('says when a corrected amount did not change what was already written', async () => {
    answer = () => Response.json({ data: { created: 1, already: 1, gone: 0, total_cents: 150_000 } }, { status: 201 })
    render(<OutsideWorkDialog clinicId="c1" items={two} onClose={vi.fn()} />)
    await press('save')
    expect(told).toEqual(['info: saved alreadySaved'])
  })

  it('does not say twice the work of a service that is called the same', () => {
    const shown = (service_name: string) => {
      const { unmount } = render(<OutsideWorkDialog clinicId="c1" items={[line('t1', 100, { name: 'Cirugía 3ros molares', service_name })]} onClose={vi.fn()} />)
      const text = screen.getByRole('dialog').textContent
      unmount()
      return text
    }
    expect(shown('Cirugia de 3ros molares')).not.toContain('Cirugia de')
    expect(shown('Extracción')).toContain('Extracción')
  })

  it('writes nothing with "not yet"', async () => {
    const onClose = vi.fn()
    render(<OutsideWorkDialog clinicId="c1" items={[two[0]]} isQuestion onClose={onClose} />)
    await press('notYet')
    expect(onClose).toHaveBeenCalledOnce()
    expect(sent).toEqual([])
  })

  it('writes only the marked ones of the list', async () => {
    render(<OutsideWorkDialog clinicId="c1" items={two} onClose={vi.fn()} />)
    // The first box is the one of all of them
    fireEvent.click(screen.getAllByRole('checkbox')[1])
    expect(amounts()[0].disabled).toBe(true)
    await press('save')
    expect(sent[0].items).toEqual([{ treatment_id: 't2', supply_id: 'endo', amount_cents: 150_000 }])
  })

  it('needs an amount and at least one, and zero is an amount', async () => {
    render(<OutsideWorkDialog clinicId="c1" items={two} onClose={vi.fn()} />)
    fireEvent.change(amounts()[0], { target: { value: '' } })
    await press('save')
    expect(screen.getByText('amountRequired')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(screen.getAllByRole('checkbox')[1])
    fireEvent.click(screen.getAllByRole('checkbox')[2])
    await press('save')
    expect(screen.getByRole('alert').textContent).toBe('chooseOne')
    expect(sent).toEqual([])

    fireEvent.click(screen.getAllByRole('checkbox')[1])
    fireEvent.change(amounts()[0], { target: { value: '0' } })
    await press('save')
    expect(sent[0].items).toEqual([{ treatment_id: 't1', supply_id: 'endo', amount_cents: 0 }])
  })

  it('stays open with what was written when it could not be saved', async () => {
    const onClose = vi.fn()
    answer = () => Response.json({ error: 'broken' }, { status: 500 })
    render(<OutsideWorkDialog clinicId="c1" items={two} onClose={onClose} />)
    fireEvent.change(amounts()[0], { target: { value: '1700' } })
    await press('save')
    expect(onClose).not.toHaveBeenCalled()
    expect(amounts()[0].value).toBe('1700')
  })
})

describe('the notice in the expenses', () => {
  const show = (changes: object = {}) => render(
    <Own><OutsideWorkNotice clinicId="c1" dates={{ from: '2026-10-01', to: '' }} canCreate startsOpen={false} onSaved={vi.fn()} {...changes} /></Own>
  )

  it('says how much is missing in the dates of the list, and opens it', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'open' }))
    expect(asked[0]).toContain('from=2026-10-01')
    expect(asked[0]).not.toContain('to=')
    expect(within(screen.getByRole('dialog', { name: 'listTitle' })).getAllByRole('spinbutton')).toHaveLength(2)
  })

  it('opens by itself when the panel sends here, and once', async () => {
    show({ startsOpen: true })
    await screen.findByRole('dialog', { name: 'listTitle' })
    await press('later')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('only informs who can not write expenses', async () => {
    show({ canCreate: false, startsOpen: true })
    expect(await screen.findByText('noticeTitle')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('the question after a treatment is done', () => {
  it('reads the ones of those treatments, and asks nothing to who can not answer', async () => {
    const { result } = renderHook(() => useOutsideQuestion('c1', true))
    await act(() => result.current.ask(['t1', 't2']))
    expect(asked[0]).toContain('treatment_id=t1&treatment_id=t2')
    expect(result.current.items).toHaveLength(2)

    const other = renderHook(() => useOutsideQuestion('c1', false))
    await act(() => other.result.current.ask(['t1']))
    expect(asked).toHaveLength(1)
    expect(other.result.current.items).toBeNull()
  })
})
