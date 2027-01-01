import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { EarningsCard } from './EarningsCard'

const range = { from: '2026-10-01', to: '2026-10-31' }
const none = { expected_cents: 0, registered_cents: 0, missing_cents: 0, works: [] }
const answer = (changes: object = {}) => ({
  revenue_cents: 3_000_000,
  costs: { expenses_cents: 1_000_000 },
  profits: { real_profit_cents: 2_000_000, real_margin_pct: 66.7 },
  open_appointments: { count: 0, collected_cents: 0, outside_cents: 0 },
  outside_work: none,
  ...changes,
}) as unknown as ProfitAnalysisData

const show = (data: ProfitAnalysisData, canOpen = { treatments: true, expenses: true }) =>
  render(<EarningsCard data={data} range={range} canOpen={canOpen} />)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T18:00:00Z') }) })
afterEach(() => { vi.useRealTimers() })

describe('EarningsCard', () => {
  it('gives one number and nothing else when it is complete', () => {
    show(answer())

    expect(screen.getByText('$20,000.00')).toBeTruthy()
    expect(screen.queryByText('missing.title')).toBeNull()
  })

  it('says what is missing, where to write it down and how much would be left', () => {
    show(answer({
      open_appointments: { count: 3, collected_cents: 400_000, outside_cents: 150_000 },
      outside_work: { expected_cents: 1_200_000, registered_cents: 100_000, missing_cents: 1_100_000, works: [{ name: 'Corona', count: 2, cents: 1_100_000 }] },
    }))

    expect(screen.getByText('$20,000.00')).toBeTruthy()
    expect(screen.getByText('missing.title')).toBeTruthy()
    // 20,000 + 4,000 - 1,500. What nobody wrote down is already out of the 20,000
    expect(screen.getByText('$22,500.00')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'estimated' })).toBeTruthy()
    expect(screen.getByText('byTreatmentDate')).toBeTruthy()
    expect(screen.getByText(/missing.open.deduction/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'missing.open.action' }).getAttribute('href'))
      .toBe('/treatments?status=pending&from=2026-10-01&to=2026-10-31')
    expect(screen.getByRole('link', { name: 'missing.outside.action' }).getAttribute('href'))
      .toBe('/expenses?from=2026-10-01&to=2026-10-31&pending=outside')
  })

  it('does not call the number incomplete for payments that it already takes away', () => {
    show(answer({ outside_work: { ...none, missing_cents: 1_100_000 } }))

    expect(screen.getByText(/sentenceWithOutside/)).toBeTruthy()
    expect(screen.getByText('missing.toWrite')).toBeTruthy()
    expect(screen.queryByText('missing.title')).toBeNull()
    expect(screen.queryByText(/missing.estimate/)).toBeNull()
  })

  it('opens only the appointments that went by, the same ones that it counts', () => {
    // 9 at night in Mexico City on 15 October: at UTC it is already the 16th
    vi.setSystemTime(new Date('2026-10-16T03:00:00Z'))
    show(answer({ open_appointments: { count: 2, collected_cents: 0, outside_cents: 0 } }))

    expect(screen.getByRole('link', { name: 'missing.open.action' }).getAttribute('href'))
      .toBe('/treatments?status=pending&from=2026-10-01&to=2026-10-14')
  })

  it('asks to close appointments without money, and does not repeat the same number', () => {
    show(answer({ open_appointments: { count: 1, collected_cents: 0, outside_cents: 0 } }))

    expect(screen.getByText('missing.open.unpaid')).toBeTruthy()
    expect(screen.queryByText(/missing.estimate/)).toBeNull()
  })

  it('does not send anybody to a screen that they can not open', () => {
    show(answer({ open_appointments: { count: 1, collected_cents: 100, outside_cents: 0 } }), { treatments: false, expenses: false })

    expect(screen.getByText('missing.title')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('does not speak of a period without movements as a gain', () => {
    show(answer({ revenue_cents: 0, costs: { expenses_cents: 0 }, profits: { real_profit_cents: 0, real_margin_pct: 0 } }))

    expect(screen.getByText('noMovement')).toBeTruthy()
  })
})
