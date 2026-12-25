import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { baseScenario, evaluateScenario } from '../scenario'
import { ProgressSection } from './ProgressSection'

vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const show = (remainingWorkDays: number, currentRevenueCents: number) => {
  const numbers = {
    status: 'ready',
    fixedCostsCents: 4_880_000,
    variableCostPercentage: 35,
    safetyMarginPercentage: 20,
    workDays: 26,
    workedDays: 26 - remainingWorkDays,
    remainingWorkDays,
  } as BreakEvenNumbers
  const result = evaluateScenario(numbers, currentRevenueCents, baseScenario(numbers, null))
  render(<ProgressSection currentRevenueCents={currentRevenueCents} result={result} />)
}

describe('ProgressSection', () => {
  it('asks for a faster pace while there are days to work', () => {
    show(1, 7_000_000)
    expect(screen.getByText('days_to_achieve')).toBeTruthy()
    expect(screen.getByText('summary.atRiskWarning')).toBeTruthy()
  })

  it.each([['some income', 7_000_000], ['no income', 0]])('only says what is missing on the last day, with %s', (_, income) => {
    show(0, income)
    expect(screen.getByText('suggestion.noDaysLeft')).toBeTruthy()
    for (const text of ['summary.atRiskWarning', 'summary.noIncomeHelp', 'summary.neededPerDay', 'days_to_achieve']) {
      expect(screen.queryByText(text)).toBeNull()
    }
  })
})
