import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { translatePage } from '@/lib/patients/translated-page'
import { useTreatmentColumns } from './treatment-columns'

// The shared setup gives back only the key, and one minute is not written like the rest
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string, values?: { count?: number; amount?: string }) =>
    values?.count !== undefined ? `${values.count} ${key}` : values?.amount ? `${key}: ${values.amount}` : key,
}))

const actions = { onEdit: vi.fn(), onPay: vi.fn(), onRefund: vi.fn(), onDelete: vi.fn(), onStatusChange: vi.fn() }

const columnsWith = (allowed: Partial<typeof actions>) => renderHook(() => useTreatmentColumns(allowed)).result.current

function dateOf(treatment: Partial<Treatment>) {
  render(<>{columnsWith(actions).columns[0].render?.(undefined, treatment as Treatment, 0)}</>)
}

describe('the date of a treatment in the list', () => {
  it('is the day it was saved with', () => {
    dateOf({ treatment_date: '2026-06-01', treatment_time: '09:30:00' })

    expect(screen.getByText(/1/).textContent).toMatch(/jun/i)
    expect(screen.getByText('09:30')).toBeDefined()
  })

  it.each(['hola', '', '2026-13-45'])('does not take the whole list down when it was saved as "%s"', (treatment_date) => {
    dateOf({ treatment_date })

    expect(screen.getByText('notAvailable', { exact: false })).toBeDefined()
  })
})

const owing = { id: 't1', status: 'completed', price_cents: 80000, pending_balance_cents: 30000 } as Treatment

const showCell = (key: string, allowed: Partial<typeof actions>, treatment = owing) =>
  render(<>{columnsWith(allowed).columns.find((column) => column.key === key)?.render?.(undefined, treatment, 0)}</>)

it('says next to the price what is owed for it, or what an appointment will bring', () => {
  const owed = (treatment: object) => {
    const { container, unmount } = showCell('price', actions, { ...owing, ...treatment })
    const text = container.textContent
    unmount()
    return text
  }

  expect(owed({})).toContain('owes: $300.00')
  expect(owed({ status: 'pending' })).toContain('toCollect: $300.00')
  expect(owed({ pending_balance_cents: 0 })).not.toMatch(/owes|toCollect/)
})

it.each([
  ['what is left of the price', { status: 'completed' }, '$650.00'],
  ['nothing for an appointment, which has not earned anything yet', { status: 'pending' }, ''],
  ['that it has no cost, instead of the whole price as profit', { status: 'completed', variable_cost_cents: 0, fixed_per_minute_cents: 0 }, 'treatments.noCostRecorded'],
])('says as calculated profit %s', (_name, changes, shown) => {
  const { container } = showCell('profit', actions, {
    ...owing, minutes: 10, variable_cost_cents: 5000, fixed_per_minute_cents: 1000, ...changes,
  } as Treatment)

  expect(container.textContent).toBe(shown)
})

// Somebody corrected it, the list was read again and the old one stayed on screen
it.each([
  ['price', '$900.00'],
  ['minutes', '45 services.minutesCount'],
])('shows the %s of now with the page translated by the browser', async (key, shown) => {
  const { render: renderCell } = columnsWith(actions).columns.find((column) => column.key === key)!
  const cellOf = (treatment: Treatment) => <>{renderCell?.(treatment[key as keyof Treatment], treatment, 0)}</>
  const stopTranslating = translatePage()
  try {
    const { container, rerender } = render(cellOf({ ...owing, minutes: 30 }))
    await act(async () => {})
    await act(async () => rerender(cellOf({ ...owing, minutes: 45, price_cents: 90000 })))

    expect(container.textContent).toContain(shown)
  } finally {
    stopTranslating()
  }
})

describe('what each person can do', () => {

  const menuWith = async (allowed: Partial<typeof actions>, treatment = owing) => {
    showCell('actions', allowed, treatment)
    fireEvent.keyDown(screen.getByRole('button', { name: 'common.actions' }), { key: 'Enter' })
    return (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
  }

  it('is everything for whoever has all the permissions', async () => {
    expect(await menuWith(actions)).toEqual([
      'common.edit', 'treatments.payment.registerPayment', 'treatments.refund.button', 'common.delete',
    ])
  })

  // Its day passed, and the state is what is missing
  it('starts with saying that it was done, in an appointment that nobody closed', async () => {
    const unclosed = { ...owing, status: 'pending', treatment_date: '2020-01-10', pending_balance_cents: 0 } as Treatment
    showCell('actions', actions, unclosed)
    fireEvent.keyDown(screen.getByRole('button', { name: 'common.actions' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'treatments.markDone' }))

    await waitFor(() => expect(actions.onStatusChange).toHaveBeenCalledWith(unclosed, 'completed'))
  })

  it('has no way to say that it was done for whoever may not change it, nor before its day', async () => {
    const { onEdit, onDelete, onStatusChange } = actions
    const past = { ...owing, status: 'pending', treatment_date: '2020-01-10' } as Treatment

    expect(await menuWith({ onDelete }, past)).toEqual(['common.delete'])
    cleanup()
    expect(await menuWith({ onEdit, onStatusChange }, { ...past, treatment_date: '2099-01-10' })).toEqual(['common.edit'])
  })

  it('is charging and refunding for the reception', async () => {
    const { onPay, onRefund } = actions

    expect(await menuWith({ onPay, onRefund })).toEqual(['treatments.payment.registerPayment', 'treatments.refund.button'])
  })

  it('has nothing to give back while nobody has paid', async () => {
    const { onPay, onRefund, onDelete } = actions
    const allowed = { onPay, onRefund, onDelete }

    expect(await menuWith(allowed, { ...owing, pending_balance_cents: 80000 })).toEqual(['treatments.payment.registerPayment', 'common.delete'])
  })

  it('has no button to charge for whoever may only edit', async () => {
    const { onEdit, onStatusChange } = actions

    expect(await menuWith({ onEdit, onStatusChange })).toEqual(['common.edit'])
    expect(screen.queryByRole('button', { name: 'treatments.payment.registerPayment' })).toBeNull()
  })

  it('is reading the list for whoever may only look', () => {
    expect(columnsWith({}).columns.map(({ key }) => key)).not.toContain('actions')
    expect(columnsWith({}).mobileColumns.map(({ key }) => key)).not.toContain('actions')

    showCell('status', {})
    expect(screen.getByText('states.completed')).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
