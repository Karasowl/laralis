import { describe, expect, it } from 'vitest'
import { expenseDbSchema, expenseFormSchema, newExpenseSchema } from './expenses'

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

  it('refuses a text that would not leave room for anything else on the screen', () => {
    const [short, long] = ['a'.repeat(500), 'a'.repeat(501)]
    const tooLong = 'expenses.validation.textTooLong'
    expect(problems({ description: long, vendor: long, invoice_number: long, notes: 'a'.repeat(5001) }))
      .toEqual({ description: tooLong, vendor: tooLong, invoice_number: tooLong, notes: 'expenses.validation.notesTooLong' })
    expect(problems({ description: short, vendor: short, invoice_number: short, notes: 'a'.repeat(5000) })).toEqual({})
    expect(expenseDbSchema.partial().safeParse({ description: long }).success).toBe(false)
  })
})

describe('a new expense that comes from another program', () => {
  const problemsOf = (values: Record<string, unknown>) => {
    const result = newExpenseSchema.safeParse({ expense_date: '2026-12-10', category: 'Otros', amount_cents: 100, ...values })
    return result.success ? [] : result.error.issues.map((issue) => issue.message)
  }

  it.each([
    [{ create_asset: true }, ['assetNameRequired', 'assetLifeRequired']],
    [{ related_supply_id: 's' }, ['quantityRequired']],
    [{ is_recurring: true }, ['recurrenceRequired']],
    [{ related_supply_id: 's', quantity: 1e300 }, ['quantityTooLarge']],
    [{ amount_cents: 1e302 }, ['amountTooLarge']],
  ])('is refused when it would be stored halfway: %j', (values, expected) => {
    expect(problemsOf(values)).toEqual(expected.map((key) => `expenses.validation.${key}`))
  })

  it('is accepted when it is complete', () => {
    expect(problemsOf({})).toEqual([])
    expect(problemsOf({ related_supply_id: 's', quantity: 2, is_recurring: true, recurrence_interval: 'yearly' })).toEqual([])
  })
})
