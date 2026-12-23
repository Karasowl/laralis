import { render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Treatment } from '@/hooks/use-treatments'
import { useTreatmentColumns } from './treatment-columns'

const actions = { onEdit: vi.fn(), onPay: vi.fn(), onRefund: vi.fn(), onDelete: vi.fn(), onStatusChange: vi.fn() }

function dateOf(treatment: Partial<Treatment>) {
  const { result } = renderHook(() => useTreatmentColumns(actions))
  render(<>{result.current.columns[0].render?.(undefined, treatment as Treatment, 0)}</>)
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
