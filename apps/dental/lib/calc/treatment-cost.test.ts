import { describe, expect, it } from 'vitest'
import {
  treatmentCostCents,
  treatmentFixedCostCents,
  treatmentFixedPerMinuteCents,
  treatmentMinutes,
} from './treatment-cost'

describe('treatment cost snapshot', () => {
  it('adds materials and time', () => {
    const treatment = { minutes: 60, fixed_cost_per_minute_cents: 500, variable_cost_cents: 13000 }
    expect(treatmentFixedCostCents(treatment)).toBe(30000)
    expect(treatmentCostCents(treatment)).toBe(43000)
  })

  it('reads the minutes and the cost per minute under any of their stored names', () => {
    expect(treatmentMinutes({ duration_minutes: 45, minutes: null })).toBe(45)
    expect(treatmentMinutes({ minutes: 45 })).toBe(45)
    expect(treatmentFixedPerMinuteCents({ fixed_per_minute_cents: 180 })).toBe(180)
    expect(treatmentCostCents({ duration_minutes: 45, fixed_per_minute_cents: 180, variable_cost_cents: 3318 })).toBe(11418)
  })

  it('returns whole cents and never a negative cost', () => {
    expect(treatmentFixedCostCents({ minutes: 45, fixed_cost_per_minute_cents: 275.97 })).toBe(12419)
    expect(treatmentCostCents({ minutes: -30, fixed_cost_per_minute_cents: 500, variable_cost_cents: -1 })).toBe(0)
    expect(treatmentCostCents({})).toBe(0)
  })
})
