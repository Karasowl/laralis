import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { RealTexts } from '@/tests/helpers/real-texts'
import { baseScenario, evaluateScenario } from '../scenario'
import { ProgressSection } from './ProgressSection'

// What people read is what is checked
vi.unmock('next-intl')
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

/** A clinic that needs $75,076.92 to pay its costs. */
const show = (remainingWorkDays: number, currentRevenueCents: number, goalCents: number | null = null, fixedCostsCents = 4_880_000) => {
  const numbers = {
    status: 'ready',
    fixedCostsCents,
    variableCostPercentage: 35,
    safetyMarginPercentage: 0,
    workDays: 26,
    workedDays: 26 - remainingWorkDays,
    remainingWorkDays,
  } as BreakEvenNumbers
  const result = evaluateScenario(numbers, currentRevenueCents, baseScenario(numbers, goalCents))
  const { container } = render(
    <RealTexts><ProgressSection currentRevenueCents={currentRevenueCents} result={result} /></RealTexts>
  )
  return { container, text: container.textContent ?? '' }
}
const WARNING = '.lucide-alert-triangle, .lucide-triangle-alert'

describe('ProgressSection', () => {
  it('says first what is missing to pay the costs, and then to reach the goal', () => {
    const { container, text } = show(9, 6_000_000, 10_000_000)
    expect(text).toContain('Te faltan $15,076.92 para cubrir los costos de este mes.')
    expect(text).toContain('Para tu meta te faltan $40,000.00')
    expect(text.indexOf('costos de este mes')).toBeLessThan(text.indexOf('Para tu meta'))
    expect(container.querySelector(WARNING)).not.toBeNull()
  })

  it('does not warn of anything once the costs are covered, even far from the goal', () => {
    const { container, text } = show(9, 8_000_000, 20_000_000)
    expect(text).toContain('Ya cubriste los costos de este mes.')
    expect(text).toContain('Para tu meta te faltan $120,000.00')
    expect(container.querySelector(WARNING)).toBeNull()
    expect(container.querySelector('[class*="bg-red"]')).toBeNull()
  })

  it('always says how much to collect per day in what is left of the month', () => {
    const { text } = show(9, 6_000_000)
    // $15,076.92 in 9 days
    expect(text).toContain('Necesitas por día en lo que queda del mes$1,675.22')
    expect(text).not.toContain('Para tu meta')
  })

  it('ends the warning about the pace with the amount per day', () => {
    show(1, 7_000_000)
    expect(screen.getByText(/este mes solo queda 1\. Para llegar necesitas \$5,076\.92 por día\.$/)).toBeTruthy()
  })

  it('does not take the goal for the profit', () => {
    const { text } = show(3, 10_000_000, 9_000_000)
    expect(text).toContain('Ya llegaste a tu meta del mes. Tu ganancia depende también de lo que registraste en Gastos, y la ves en el Panel.')
  })

  it('does not speak of a goal that nobody set', () => {
    const { text } = show(3, 8_000_000)
    expect(text).toContain('Costos cubiertos')
    expect(text).not.toMatch(/meta/i)
  })

  it('says nothing of the costs of a clinic that did not type them', () => {
    const { text } = show(9, 3_000_000, 6_000_000, 0)
    expect(text).not.toContain('costos de este mes')
    expect(text).toContain('Para tu meta te faltan $30,000.00')
  })

  it('says which money counts', () => {
    expect(show(9, 6_000_000).text).toContain('Solo se incluyen los cobros de citas completadas, por fecha del tratamiento.')
    expect(show(9, 6_000_000, null, 0).text).toContain('Solo se incluyen los cobros de citas completadas, por fecha del tratamiento.')
  })

  it.each([['some income', 7_000_000, '$5,076.92'], ['no income', 0, '$75,076.92']])(
    'only says what is missing on the last day, with %s',
    (_, income, gap) => {
      const { text } = show(0, income)
      expect(text).toContain(`Ya no quedan días laborales este mes y faltan ${gap} para cubrir tus costos`)
      expect(text).not.toContain('por día')
    }
  )
})
