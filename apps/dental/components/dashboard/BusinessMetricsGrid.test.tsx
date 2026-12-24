import { fireEvent, render, screen, within } from '@testing-library/react'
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

const show = (changes: Partial<BreakEvenNumbers> = {}, patientsPerDay = 1) => render(
  <BusinessMetricsGrid
    costs={{ ...costs, ...changes }}
    averageTicketCents={100_000}
    completedTreatments={20}
    servicePricesCents={[]}
    currentRevenueCents={2_000_000}
    isFinished={false}
    patientsSeen={20}
    patientsPerDay={patientsPerDay}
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

  // 20 patients in 10 days worked out of 20
  const openHelp = async (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: label }))
    return within(await screen.findByRole('dialog', { name: label }))
  }

  it('explains a rate over the whole period with the days of the whole period', async () => {
    show()
    expect(screen.getByText('perWorkedDay')).toBeTruthy()
    const help = await openHelp('currentPatients')
    expect(help.getByText('tooltips.currentPatients.formula')).toBeTruthy()
    expect(help.getByText('tooltips.currentPatients.labels.workDays')).toBeTruthy()
    expect(help.getByText('tooltips.currentPatients.labels.workedDays')).toBeTruthy()
  })

  it('explains a rate per day worked with the days worked, and does not repeat it', async () => {
    show({}, 2)
    expect(screen.queryByText('perWorkedDay')).toBeNull()
    const help = await openHelp('currentPatients')
    expect(help.getByText('tooltips.currentPatients.formulaWorked')).toBeTruthy()
    expect(help.queryByText('tooltips.currentPatients.labels.workDays')).toBeNull()
  })

  it('divides the new patients by the same days', async () => {
    show({}, 2)
    const help = await openHelp('newPatients')
    expect(help.getByText('tooltips.newPatients.formulaWorked')).toBeTruthy()
  })
})
