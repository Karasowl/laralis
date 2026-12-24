import { describe, expect, it } from 'vitest'
import type { Permission } from '@/lib/permissions/types'
import { panelAccess } from './use-panel-access'

const accessWith = (...granted: Permission[]) => panelAccess((permission) => granted.includes(permission))

describe('panelAccess', () => {
  it('shows everything to who can do everything', () => {
    expect(Object.values(panelAccess(() => true)).every(Boolean)).toBe(true)
  })

  it('does not open the panel with a permission that fills none of its numbers', () => {
    expect(accessWith('expenses.view', 'fixed_costs.view', 'break_even.view').panel).toBe(false)
    expect(accessWith('financial_reports.view').panel).toBe(true)
  })

  it('asks for every cost behind the break-even point, one missing would be a zero', () => {
    expect(accessWith('break_even.view').breakEven).toBe(false)
    expect(accessWith('break_even.view', 'fixed_costs.view', 'assets.view')).toMatchObject({
      breakEven: true,
      breakEvenScreen: false,
    })
  })

  it('only offers to change the goal to who can read it and save it', () => {
    expect(accessWith('settings.edit').editGoal).toBe(false)
    expect(accessWith('settings.view').editGoal).toBe(false)
    expect(accessWith('settings.view', 'settings.edit').editGoal).toBe(true)
  })
})
