import { nextDueDate } from '@/convex/recurringExpenses'
import { addDays, addMonthsPgStyle } from '@/convex/lib/recurringDates'

type Repetition = Record<string, any>

const repeats = (expense: Repetition) => Boolean(expense.is_recurring && expense.recurrence_interval)

/** First date the daily job has to create, null when the expense does not repeat */
export function firstDueDate(expense: Repetition): string | null {
  if (!repeats(expense)) return null
  return nextDueDate(expense.expense_date, expense.recurrence_interval, expense.recurrence_day, expense.expense_date)
}

/** The screen sends every field on each edit, so the values are compared instead of their presence */
export function keepsRepetition(before: Repetition, after: Repetition): boolean {
  if (!repeats(before) || !repeats(after)) return !repeats(before) && !repeats(after)

  const day = (expense: Repetition) =>
    expense.recurrence_interval === 'monthly' ? expense.recurrence_day || Number(expense.expense_date.slice(8, 10)) : null
  return Boolean(before.next_recurrence_date) &&
    before.recurrence_interval === after.recurrence_interval &&
    before.expense_date === after.expense_date &&
    day(before) === day(after)
}

/**
 * Next date after changing the repetition. It continues after the last period that was
 * already created, even if the person deleted it, so no period is ever created twice.
 */
export function dueDateAfterEdit(before: Repetition, after: Repetition, lastCreated: string | null): string | null {
  if (!repeats(after)) return null

  let from = lastCreated && lastCreated > after.expense_date ? lastCreated : after.expense_date
  const pending = repeats(before) ? before.next_recurrence_date : null
  if (pending && pending > firstDueDate(before)!) {
    const createdUntil = before.recurrence_interval === 'weekly'
      ? addDays(pending, -7)
      : addMonthsPgStyle(pending, before.recurrence_interval === 'yearly' ? -12 : -1)
    if (createdUntil > from) from = createdUntil
  }
  return nextDueDate(from, after.recurrence_interval, after.recurrence_day, after.expense_date)
}
