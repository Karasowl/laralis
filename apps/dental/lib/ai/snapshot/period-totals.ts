/**
 * Totals of a date range with the same definitions the panel uses. Pure functions.
 *
 * Refunded treatments never add to the income: the patient got the money back.
 */
import { collectedRevenueCents, completedBilledRevenueCents } from '@/lib/calc/metrics'
import { patientsAcquiredInRange } from '@/lib/calc/patient-acquisition'
import { countUniqueCompletedPatientsInRange } from '@/lib/calc/patient-metrics'
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { cents, dayOf, round2, type Row } from './rows'

export interface DateRange {
  from: string
  to: string
}

export interface ServiceTotals {
  service_id: string
  service_name: string
  /** Completed and not refunded */
  count: number
  billed_cents: number
  /** Of every completed one: what a refunded treatment used was spent anyway */
  cost_cents: number
  profit_cents: number
}

export interface PeriodTotals extends DateRange {
  /** What patients paid. The panel calls it income */
  income_cents: number
  /** Price of the completed treatments, paid or not */
  billed_cents: number
  uncollected_cents: number
  /** Of every completed treatment: the refunded ones used theirs too */
  materials_cents: number
  /** Billed minus materials. The panel calls it Utilidad Bruta */
  gross_profit_cents: number
  /** total leaves out the cancelled ones; completed includes the refunded ones */
  treatments: { total: number; completed: number; pending: number; cancelled: number; refunded: number }
  patients: { attended: number; new: number }
  services: ServiceTotals[]
  expenses_cents?: number
  expenses_count?: number
  expenses_by_category?: Array<{ category: string; amount_cents: number }>
  profit_cents?: number
  profit_margin_pct?: number | null
}

export function monthRange(day: string): DateRange {
  const date = parseLocalDate(day)
  return {
    from: formatDateToISO(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: formatDateToISO(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  }
}

export function previousMonth(day: string): DateRange {
  const date = parseLocalDate(day)
  return monthRange(formatDateToISO(new Date(date.getFullYear(), date.getMonth() - 1, 1)))
}

/** The last days up to today, today included */
export function lastDays(today: string, days: number): DateRange {
  const date = parseLocalDate(today)
  date.setDate(date.getDate() - (days - 1))
  return { from: formatDateToISO(date), to: today }
}

export const inRange = (day: string, { from, to }: DateRange) => day !== '' && day >= from && day <= to

/**
 * First appointment of each patient that was not cancelled: the day every screen counts them as new.
 * Someone whose appointment has not come yet is not in the map.
 */
export function firstVisitByPatient(treatments: Row[], today: string): Map<string, string> {
  const first = new Map<string, string>()
  for (const treatment of treatments) {
    const day = dayOf(treatment.treatment_date)
    if (!treatment.patient_id || !day || day > today || treatment.status === 'cancelled') continue
    const patient = String(treatment.patient_id)
    const known = first.get(patient)
    if (!known || day < known) first.set(patient, day)
  }
  return first
}

/** Money received for one treatment, as the panel adds it up */
export const treatmentIncome = (treatment: Row) => (treatment.is_refunded ? 0 : collectedRevenueCents(treatment))

/**
 * Cost saved in the treatment the day it was done, so later price or cost changes do not alter it.
 * Imported rows have the long names of the columns and newer ones both.
 */
export const treatmentCost = (treatment: Row) =>
  Math.round(
    (Number(treatment.fixed_cost_per_minute_cents ?? treatment.fixed_per_minute_cents) || 0) *
      (Number(treatment.duration_minutes ?? treatment.minutes) || 0)
  ) + cents(treatment.variable_cost_cents)

/** What it left: a refunded treatment gave its money back, and its cost was already spent */
export const treatmentProfit = (treatment: Row) =>
  treatment.status === 'completed' ? billedFor(treatment) - treatmentCost(treatment) : 0

const billedFor = (treatment: Row) => (treatment.is_refunded ? 0 : completedBilledRevenueCents(treatment))

const sum = (rows: Row[], amount: (row: Row) => number) => rows.reduce((total, row) => total + amount(row), 0)

function serviceTotals(completed: Row[]): ServiceTotals[] {
  const byService = new Map<string, ServiceTotals>()
  for (const treatment of completed) {
    const id = String(treatment.service_id ?? '')
    const entry = byService.get(id) ?? {
      service_id: id,
      service_name: String(treatment.service_name ?? ''),
      count: 0,
      billed_cents: 0,
      cost_cents: 0,
      profit_cents: 0,
    }
    if (!treatment.is_refunded) entry.count += 1
    entry.billed_cents += billedFor(treatment)
    entry.cost_cents += treatmentCost(treatment)
    entry.profit_cents = entry.billed_cents - entry.cost_cents
    byService.set(id, entry)
  }
  return Array.from(byService.values()).sort((a, b) => b.profit_cents - a.profit_cents)
}

/** Without expenses (the person may not see them) the result has no expenses and no profit */
export function periodTotals(rows: { treatments: Row[]; expenses?: Row[] }, range: DateRange, today: string): PeriodTotals {
  const inPeriod = rows.treatments.filter((row) => inRange(dayOf(row.treatment_date), range))
  const active = inPeriod.filter((row) => row.status !== 'cancelled')
  const completed = active.filter((row) => row.status === 'completed')
  const sold = completed.filter((row) => !row.is_refunded)
  const income = sum(sold, treatmentIncome)
  const billed = sum(sold, completedBilledRevenueCents)
  const materials = sum(completed, (row) => cents(row.variable_cost_cents))

  const totals: PeriodTotals = {
    ...range,
    income_cents: income,
    billed_cents: billed,
    uncollected_cents: billed - income,
    materials_cents: materials,
    gross_profit_cents: billed - materials,
    treatments: {
      total: active.length,
      completed: completed.length,
      pending: active.length - completed.length,
      cancelled: inPeriod.length - active.length,
      refunded: completed.length - sold.length,
    },
    patients: {
      attended: countUniqueCompletedPatientsInRange(rows.treatments, range.from, range.to),
      new: patientsAcquiredInRange(firstVisitByPatient(rows.treatments, today), range.from, range.to).size,
    },
    services: serviceTotals(completed),
  }
  if (!rows.expenses) return totals

  const expenses = rows.expenses.filter((row) => inRange(dayOf(row.expense_date), range))
  const spent = sum(expenses, (row) => cents(row.amount_cents))
  const byCategory = new Map<string, number>()
  for (const expense of expenses) {
    const category = String(expense.category || '')
    byCategory.set(category, (byCategory.get(category) ?? 0) + cents(expense.amount_cents))
  }
  return {
    ...totals,
    expenses_cents: spent,
    expenses_count: expenses.length,
    expenses_by_category: Array.from(byCategory, ([category, amount_cents]) => ({ category, amount_cents })).sort(
      (a, b) => b.amount_cents - a.amount_cents
    ),
    profit_cents: income - spent,
    profit_margin_pct: income > 0 ? round2(((income - spent) / income) * 100) : null,
  }
}
