import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BusinessMetricsGrid } from './BusinessMetricsGrid'
import type { BreakEvenNumbers } from './panel/break-even'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const costs = {
  status: 'ready',
  breakEvenCents: 6_000_000,
  workDays: 20,
  workedDays: 10,
  remainingWorkDays: 10,
} as BreakEvenNumbers

const show = (changes: Partial<BreakEvenNumbers> = {}) => render(
  <BusinessMetricsGrid
    costs={{ ...costs, ...changes }}
    averageTicketCents={100_000}
    completedTreatments={20}
    servicePricesCents={[]}
    currentRevenueCents={2_000_000}
    isFinished={false}
    patientsSeen={20}
    patientsPerDay={1}
    newPatientsPerDay={0.5}
  />
)

describe('BusinessMetricsGrid', () => {
  it('plans the patients that cover what is missing', () => {
    show()
    expect(screen.getByText('4')).toBeTruthy()
    expect(screen.getByText('toReachBreakEven')).toBeTruthy()
  })

  it('asks for the costs only to a clinic that has not typed them', () => {
    show({ status: 'noCosts', breakEvenCents: 0 })
    expect(screen.getByText('needsFixedCosts')).toBeTruthy()
  })

  it('says why no amount covers the costs when the variable cost takes all the income', () => {
    show({ status: 'unreachable', breakEvenCents: 0 })
    expect(screen.getByText('unreachable')).toBeTruthy()
    expect(screen.queryByText('needsFixedCosts')).toBeNull()
  })
})
