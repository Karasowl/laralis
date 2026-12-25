import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BreakEvenProgress } from './BreakEvenProgress'

vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string, values?: Record<string, unknown>) => (
    values ? `${key} ${JSON.stringify(values)}` : key
  ),
}))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const show = (remainingWorkingDays: number, currentRevenueCents: number) => {
  render(
    <BreakEvenProgress
      clinicId="clinic"
      breakEvenCents={7_500_000}
      suggestedTargetCents={9_000_000}
      currentRevenueCents={currentRevenueCents}
      actualDaysWorked={26 - remainingWorkingDays}
      totalWorkDaysInPeriod={26}
      remainingWorkingDays={remainingWorkingDays}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'expand' }))
}

describe('BreakEvenProgress', () => {
  it('says how much to bring in each day that is left', () => {
    show(2, 7_000_000)
    expect(screen.getByText('atRisk')).toBeTruthy()
    expect(screen.getByText(/^suggestion\.message .*\$10,000\.00/)).toBeTruthy()
  })

  it.each([['some income', 7_000_000, '$20,000.00'], ['no income', 0, '$90,000.00']])(
    'does not ask for a faster pace when no day is left, with %s',
    (_, income, gap) => {
      show(0, income)
      expect(screen.getByText(`suggestion.noDaysLeft {"gap":"${gap}"}`)).toBeTruthy()
      expect(screen.queryByText('atRisk')).toBeNull()
      expect(screen.queryByText('noRevenueYet')).toBeNull()
      expect(screen.queryByText('suggestion.title')).toBeNull()
    }
  )

  it('does not ask for more effort in the help of the state when no day is left', async () => {
    show(0, 7_000_000)
    fireEvent.click(screen.getByRole('button', { name: 'status.danger' }))
    const help = await screen.findByRole('dialog', { name: 'status.danger' })
    expect(help.textContent).toBe('suggestion.noDaysLeft {"gap":"$20,000.00"}')
  })

  it('does not say that the goal was exceeded when it was met exactly', () => {
    show(0, 9_000_000)
    expect(screen.getByText(/^goalReached .*"isExact":"true"/)).toBeTruthy()
  })
})
