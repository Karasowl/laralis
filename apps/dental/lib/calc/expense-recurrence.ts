import { parseLocalDate } from '@/lib/date-utils'

export const RECURRENCE_INTERVAL_VALUES = ['weekly', 'monthly', 'yearly'] as const

export type ExpenseRecurrenceInterval = typeof RECURRENCE_INTERVAL_VALUES[number]

/** Day of the month, or of the week (1 is Monday) for a weekly expense. */
export function getDefaultRecurrenceDay(
  expenseDate: string,
  interval: ExpenseRecurrenceInterval
): number {
  if (interval === 'weekly') return expenseDate ? parseLocalDate(expenseDate).getDay() || 7 : 1
  return Math.min(Number(expenseDate.slice(-2)) || 1, 31)
}
