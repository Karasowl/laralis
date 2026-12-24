import { act, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormModal } from '@/components/ui/form-modal'
import type { Treatment } from '@/hooks/use-treatments'
import type { PendingChange } from '../change-questions'
import { ChangeWindows } from './ChangeWindows'

const treatment = {
  id: 't1', patient_id: 'p1', service_id: 's1', patient: { id: 'p1', first_name: 'Ana', last_name: 'Prueba' },
  service: { id: 's1', name: 'Resina' }, status: 'pending', treatment_date: '2026-03-10', treatment_time: '10:00',
  minutes: 45, margin_pct: 60, price_cents: 250000, amount_paid_cents: 50000, pending_balance_cents: 200000,
} as unknown as Treatment

/** Nothing is painted here, so what covers what is read from the class that says how high a window goes, and then from their order */
const heightOf = (window: Element) => Number(/(?:^|\s)z-\[(\d+)\]/.exec(window.className)?.[1])
const topWindow = () => Array.from(document.querySelectorAll('[role="dialog"]'))
  .reduce((top, window) => (heightOf(window) >= heightOf(top) ? window : top))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

describe('the windows that ask', () => {
  const screenWith = (asking: PendingChange | null) => (
    <SWRConfig value={{ provider: () => new Map() }}>
      <FormModal open onOpenChange={vi.fn()} title="the form" onSubmit={vi.fn()}>fields</FormModal>
      <ChangeWindows isOverForm asking={asking} onClose={vi.fn()} onAnswer={vi.fn()} />
    </SWRConfig>
  )

  it.each([
    ['charge', 'title', { status: 'completed' }],
    ['money', 'title', { status: 'cancelled' }],
    ['future', 'complete.futureTitle', { status: 'completed' }],
    ['courtesy', 'complete.courtesyTitle', { status: 'completed' }],
    ['credit_used', 'money.usedTitle', { status: 'pending' }],
  ] as const)('are over the form that opened them, and not hidden behind it: %s', async (question, title, changes) => {
    const { rerender } = render(screenWith(null))
    expect(topWindow()).toBe(screen.getByRole('dialog', { name: 'the form' }))

    await act(async () => rerender(screenWith({ treatment, changes, question })))
    expect(topWindow()).toBe(screen.getByRole('dialog', { name: title }))
  })
})
