import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { useTreatmentColumns } from './treatment-columns'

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

it('says what the amount next to the notes is', () => {
  showCell('notes', actions)
  expect(screen.getByRole('button').textContent).toBe('owes')
})

describe('what each person can do', () => {

  const menuWith = async (allowed: Partial<typeof actions>) => {
    showCell('actions', allowed)
    fireEvent.keyDown(screen.getByRole('button', { name: 'common.actions' }), { key: 'Enter' })
    return (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
  }

  it('is everything for whoever has all the permissions', async () => {
    expect(await menuWith(actions)).toEqual([
      'common.edit', 'treatments.payment.registerPayment', 'treatments.refund.button', 'common.delete',
    ])
  })

  it('is charging and refunding for the reception', async () => {
    const { onPay, onRefund } = actions

    expect(await menuWith({ onPay, onRefund })).toEqual(['treatments.payment.registerPayment', 'treatments.refund.button'])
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
