import { describe, expect, it } from 'vitest'
import { expenseDbSchema, expenseFormSchema } from './expenses'

// The form keeps what the person typed, so numbers arrive as text
const form = (values: Record<string, unknown> = {}) =>
  expenseFormSchema.safeParse({ expense_date: '2026-12-10', category: 'Otros', amount_pesos: '100', ...values })
const problems = (values: Record<string, unknown>) => {
  const result = form(values)
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]))
}

describe('expense form', () => {
  it('reads the numbers as they were typed', () => {
    expect(form({ amount_pesos: '0.50', related_supply_id: 's', quantity: '2', recurrence_day: '31' }).data)
      .toMatchObject({ amount_pesos: 0.5, quantity: 2, recurrence_day: 31 })
    expect(form({ amount_pesos: '9999999.99', quantity: '', recurrence_day: '', asset_useful_life_years: '' }).data)
      .toMatchObject({ amount_pesos: 9999999.99, quantity: undefined, recurrence_day: undefined, asset_useful_life_years: undefined })
  })

  it('asks for an amount greater than zero', () => {
    for (const amount_pesos of ['', '0', '-5', undefined, null]) {
      expect(problems({ amount_pesos })).toEqual({ amount_pesos: expect.stringMatching(/amountPositive|amountInvalid/) })
    }
  })

  it('refuses a year that was typed wrong', () => {
    expect(problems({ expense_date: '' })).toEqual({ expense_date: 'expenses.validation.dateRequired' })
    for (const expense_date of ['0026-10-12', '20266-10-12']) {
      expect(problems({ expense_date })).toEqual({ expense_date: 'expenses.validation.dateInvalid' })
      expect(expenseDbSchema.partial().safeParse({ expense_date }).success).toBe(false)
    }
    expect(expenseDbSchema.partial().parse({ expense_date: '2026-10-12T15:00:00Z' })).toEqual({ expense_date: '2026-10-12' })
  })

  it('refuses a day that is not in the calendar', () => {
    for (const expense_date of ['2026-02-31', '2026-13-45', '2026-00-10', '24/12/2026', 'ayer']) {
      expect(problems({ expense_date })).toEqual({ expense_date: 'expenses.validation.dateInvalid' })
      expect(expenseDbSchema.partial().safeParse({ expense_date }).success).toBe(false)
    }
    expect(problems({ expense_date: '2028-02-29' })).toEqual({})
  })

  it('asks how much was bought when the expense adds stock', () => {
    expect(problems({ related_supply_id: 's', quantity: '' })).toEqual({ quantity: 'expenses.validation.quantityRequired' })
    expect(problems({ related_supply_id: 's', quantity: '1.5' })).toEqual({ quantity: 'expenses.validation.wholeNumber' })
    expect(problems({ quantity: '' })).toEqual({})
  })

  it('asks for the data of the asset only when it creates one', () => {
    expect(problems({ create_asset: true, asset_name: ' ', asset_useful_life_years: '' })).toEqual({
      asset_name: 'expenses.validation.assetNameRequired',
      asset_useful_life_years: 'expenses.validation.assetLifeRequired',
    })
    expect(problems({ create_asset: true, asset_name: 'Sillón', asset_useful_life_years: '5' })).toEqual({})
    expect(problems({ create_asset: false, asset_name: '' })).toEqual({})
  })
})
