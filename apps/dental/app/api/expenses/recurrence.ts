import { nextDueDate } from '@/convex/recurringExpenses'
import { addDays, addMonthsPgStyle } from '@/convex/lib/recurringDates'
import { clinicToday } from './plan-period'

type Repetition = Record<string, any>

const repeats = (expense: Repetition) => Boolean(expense.is_recurring && expense.recurrence_interval)
const monthOf = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))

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

  const following = (from: string) =>
    nextDueDate(from, after.recurrence_interval, after.recurrence_day, after.expense_date)
  const sameInterval = before.recurrence_interval === after.recurrence_interval

  let created = lastCreated
  const pending = repeats(before) ? before.next_recurrence_date : null
  if (pending && pending > firstDueDate(before)!) {
    let createdUntil = before.recurrence_interval === 'weekly'
      ? addDays(pending, -7)
      : addMonthsPgStyle(pending, before.recurrence_interval === 'yearly' ? -12 : -1)
    // From May to August, every year moves three months. From May to April of the next year, one month back
    if (after.recurrence_interval === 'yearly' && sameInterval) {
      const sameYear = before.expense_date.slice(0, 4) === after.expense_date.slice(0, 4)
      const months = monthOf(after.expense_date) - monthOf(before.expense_date)
      createdUntil = addMonthsPgStyle(createdUntil, sameYear ? months : months - 12 * Math.round(months / 12))
    }
    // The person can move the date of an expense that was created, but not the pending one
    if (sameInterval || !created || createdUntil > created) created = createdUntil
  }

  // It was weekly or monthly by mistake: a copy created then is not the one of its month or its year
  const startsOver = !sameInterval && after.recurrence_interval !== 'weekly'
  let due = following(!startsOver && created && created > after.expense_date ? created : after.expense_date)
  while (startsOver && created && due <= created) due = following(due)

  // An expense that was here and starts to repeat, or repeats again, continues on the next date: what passed
  // while it was stopped was almost never paid. Only a new expense with a past date creates its past periods.
  // An old one without a next date never repeated either
  const wasStopped = !repeats(before) || !before.next_recurrence_date
  const today = clinicToday()
  while (wasStopped && due < today) due = following(due)
  return due
}
