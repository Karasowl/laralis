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

const show = (
  changes: Partial<BreakEvenNumbers> = {},
  patientsPerDay = 1,
  period: Partial<Parameters<typeof BusinessMetricsGrid>[0]> = {}
) => render(
  <BusinessMetricsGrid
    costs={{ ...costs, ...changes }}
    averageTicketCents={100_000}
    completedTreatments={20}
    servicePricesCents={[]}
    currentRevenueCents={2_000_000}
    isFinished={false}
    visits={20}
    patientsPerDay={patientsPerDay}
    newPatientsPerDay={0.5}
    {...period}
  />
)

const openHelp = async (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: label }))
  return within(await screen.findByRole('dialog', { name: label }))
}

describe('BusinessMetricsGrid', () => {
  it('asks for the visits that cover what is missing, with what each visit leaves', () => {
    // $40,000 are missing in 10 days. The 40 treatments of $500 were done in 20 visits of $1,000
    show({}, 1, { averageTicketCents: 50_000, completedTreatments: 40, billedRevenueCents: 2_000_000, isMonth: true })
    expect(screen.getByText('4.0')).toBeTruthy()
    expect(screen.getByText('toReachBreakEven')).toBeTruthy()
  })

  it('uses the price of each treatment for who can not see the visits', async () => {
    show({}, 1, { averageTicketCents: 50_000, completedTreatments: 40, billedRevenueCents: 2_000_000, visits: undefined })
    expect(screen.getByText('8.0')).toBeTruthy()
    const help = await openHelp('patientsNeeded')
    expect(help.getByText('tooltips.patientsNeeded.ticketFrom.treatments')).toBeTruthy()
    expect(help.queryByText('tooltips.patientsNeeded.ticketFrom.visits')).toBeNull()
  })

  it('keeps the prices of the services while there are few treatments', () => {
    show({}, 1, { completedTreatments: 9, billedRevenueCents: 900_000, servicePricesCents: [150_000, 250_000] })
    expect(screen.getByText('2.0')).toBeTruthy()
    expect(screen.getByText('ticketFrom.services')).toBeTruthy()
  })

  it('leaves the judgement of the month to the goal', () => {
    // 1 visit a day out of the 4 that are needed
    const { container } = show()
    expect(container.textContent).not.toContain('%')
    expect(container.innerHTML).not.toMatch(/amber|emerald/)
  })

  it('asks for nothing in a finished period, where nobody else can come', () => {
    show({ breakEvenCents: 3_000_000 }, 1, { isFinished: true, currentRevenueCents: 1_000_000 })
    expect(screen.queryByText('patientsNeeded')).toBeNull()
    expect(screen.queryByText('toReachBreakEven')).toBeNull()
    expect(screen.getByText('currentPatients')).toBeTruthy()
    expect(screen.getByText('1.0')).toBeTruthy()
  })

  it('says that the costs are already paid', () => {
    show({}, 1, { currentRevenueCents: 6_100_000 })
    expect(screen.getByText('breakEvenCovered')).toBeTruthy()
    expect(screen.getByText('0')).toBeTruthy()
  })

  it('compares nothing in a period that has not started', () => {
    show({ workedDays: 0 }, 0, { isUpcoming: true, currentRevenueCents: 0, visits: 0 })
    expect(screen.getByText('periodUpcoming')).toBeTruthy()
    expect(screen.getByText('toReachBreakEvenInPeriod')).toBeTruthy()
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

  // 20 visits in 10 days worked out of 20
  it('explains a rate over the whole period with the days of the whole period', async () => {
    show()
    expect(screen.getByText('perWorkedDay')).toBeTruthy()
    const help = await openHelp('currentPatients')
    expect(help.getByText('tooltips.currentPatients.formula')).toBeTruthy()
    expect(help.getByText('tooltips.currentPatients.labels.visits').closest('div')?.textContent).toContain('20')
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

  it('explains the day that was worked although the schedule does not count it', async () => {
    show({ workDays: 0, workedDays: 0 }, 1, { visits: 1 })
    const help = await openHelp('currentPatients')
    const days = help.getByText('tooltips.currentPatients.labels.workedDays').closest('div')
    expect(days?.textContent).toContain('1')
  })

  it('says how many new patients there were, and only to who can see them', () => {
    const { unmount } = show({}, 1, { newPatients: 5 })
    expect(screen.getByText('newPatientsTotal')).toBeTruthy()
    unmount()
    show()
    expect(screen.queryByText('newPatientsTotal')).toBeNull()
  })

  it('divides the new patients by the same days', async () => {
    show({}, 2)
    const help = await openHelp('newPatients')
    expect(help.getByText('tooltips.newPatients.formulaWorked')).toBeTruthy()
  })
})
