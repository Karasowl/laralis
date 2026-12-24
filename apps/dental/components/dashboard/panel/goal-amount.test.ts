import { describe, expect, it } from 'vitest'
import { parseGoalCents } from './goal-amount'

describe('parseGoalCents', () => {
  it('reads what a person types or pastes', () => {
    expect(parseGoalCents('95000')).toBe(9_500_000)
    expect(parseGoalCents('$ 95,000.50')).toBe(9_500_050)
    expect(parseGoalCents('0.1')).toBe(10)
    expect(parseGoalCents('')).toBe(0)
  })

  it('refuses what is not an amount, instead of saving a zero', () => {
    for (const typed of ['12e', '-5', 'abc', '.', '1,5', '1.2.3', '95.000', '9'.repeat(20)]) {
      expect(parseGoalCents(typed), typed).toBeNull()
    }
  })
})
