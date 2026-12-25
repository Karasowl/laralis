/**
 * Summary of the clinic that Lara gets with every question, already limited to what the
 * person may see on the screens. A part they cannot see is left out, not sent as zero.
 */
import { stockStatus, type StockStatus } from '@/app/supplies/components/supply-row'
import { sameDays } from '@/lib/calc/comparison'
import type { Supply } from '@/lib/types'
import { categoryPath, isExpenseCategory } from '../actions/plan'
import type { ClinicDataLoader } from '../data-tools'
import { breakEven, type BreakEven } from './break-even'
import { capacityIn, type Capacity } from './capacity'
import { lastDays, monthRange, periodTotals, previousMonth, type DateRange, type PeriodTotals } from './period-totals'
import { dayOf, type Row } from './rows'
import { loadCategories, loadCostInputs, loadOutside, loadRecipes } from './sources'
import {
  assetDepreciation,
  clinicSchedule,
  fixedCostPerMinute,
  monthlyFixedCosts,
  serviceCosts,
  type Schedule,
  type ServiceCost,
} from './service-costs'

export interface Appointment {
  date: string
  time: string | null
  patient: string
  service: string
  status: string
  refunded: boolean
  price_cents: number
  paid_cents: number
}

/** Totals of a period without the parts the person may not see */
export type VisibleTotals = DateRange & Partial<PeriodTotals>

export interface ClinicOverview {
  today: string
  clinic: { id: string; name: string; currency: string; locale: string }
  sees: { finances: boolean; expenses: boolean; treatments: boolean; patients: boolean }
  periods: {
    this_month: VisibleTotals
    /** What the panel compares this month with while it goes by. */
    last_month_same_days: VisibleTotals
    last_month: VisibleTotals
    last_30_days: VisibleTotals
  } | null
  schedule?: Schedule | null
  capacity?: Capacity
  fixed_costs?: {
    manual_cents: number
    depreciation_cents: number
    total_cents: number
    per_minute_cents: number
    items: Array<{ name: string; amount_cents: number }>
    assets: Array<{ name: string; monthly_cents: number }>
  }
  break_even?: BreakEven
  services?: ServiceCost[]
  patients?: { total: number }
  appointments?: Appointment[]
  supplies?: { total: number; out: string[]; low: string[] }
  /** Only for people who can record expenses: the ids the action needs */
  expense_categories?: Array<{ id: string; name: string }>
}

const MAX_APPOINTMENTS = 50

const nameOf = (row: Row, field = 'name') => String(row[field] ?? '')

function visible(totals: PeriodTotals, sees: ClinicOverview['sees']): VisibleTotals {
  const { from, to, treatments, patients, expenses_cents, expenses_count, expenses_by_category, ...finances } = totals
  return {
    from,
    to,
    ...(sees.finances && finances),
    ...(sees.expenses && { expenses_cents, expenses_count, expenses_by_category }),
    ...(sees.treatments && { treatments }),
    ...(sees.patients && { patients }),
  }
}

function appointments(treatments: Row[], from: string): Appointment[] {
  return treatments
    .filter((row) => dayOf(row.treatment_date) >= from)
    .sort(
      (a, b) =>
        dayOf(b.treatment_date).localeCompare(dayOf(a.treatment_date)) ||
        String(a.treatment_time ?? '').localeCompare(String(b.treatment_time ?? ''))
    )
    .slice(0, MAX_APPOINTMENTS)
    .map((row) => ({
      date: dayOf(row.treatment_date),
      time: row.treatment_time ? String(row.treatment_time).slice(0, 5) : null,
      patient: nameOf(row, 'patient_name'),
      service: nameOf(row, 'service_name'),
      status: String(row.status || 'scheduled'),
      refunded: Boolean(row.is_refunded),
      price_cents: Number(row.price_cents) || 0,
      // A cancelled one is marked as paid because it owes nothing, not because somebody paid it
      paid_cents: Number(row.amount_paid_cents) || (row.is_paid && row.status !== 'cancelled' ? Number(row.price_cents) || 0 : 0),
    }))
}

export async function buildOverview(loader: ClinicDataLoader, today: string): Promise<ClinicOverview> {
  const [finances, seesExpenses, seesTreatments, seesPatients, seesServices, seesSupplies, seesSettings, seesFixed, seesAssets, seesBreakEven, savesExpenses, acts] =
    await Promise.all(
      (
        [
          'financial_reports.view', 'expenses.view', 'treatments.view', 'patients.view', 'services.view', 'supplies.view',
          'settings.view', 'fixed_costs.view', 'assets.view', 'break_even.view', 'expenses.create', 'lara.execute_actions',
        ] as const
      ).map((permission) => loader.can(permission))
    )
  const expenses = finances || seesExpenses

  const [clinic, treatments, expenseRows, patients, services, supplies, costs, categories] = await Promise.all([
    loader.clinic(),
    finances || seesTreatments || seesPatients || seesBreakEven ? loader.rows('treatments') : [],
    expenses ? loader.rows('expenses') : undefined,
    seesPatients ? loader.rows('patients') : undefined,
    seesServices || seesTreatments || finances ? loader.rows('services') : [],
    seesServices || seesSupplies ? loader.rows('supplies') : [],
    loadCostInputs(loader),
    savesExpenses && acts ? loadCategories(loader.clinicId) : undefined,
  ])
  const [recipes, outside] = await Promise.all([
    seesServices ? loadRecipes(services) : [],
    finances && expenseRows ? loadOutside(loader, treatments, expenseRows) : [],
  ])
  const serviceNames = new Map(services.map((row) => [String(row.id), nameOf(row)]))
  const patientNames = new Map(
    (patients ?? []).map((row) => [String(row.id), [row.first_name, row.last_name].filter(Boolean).join(' ')])
  )
  const named = treatments.map((row) => ({
    ...row,
    service_name: serviceNames.get(String(row.service_id)) ?? '',
    patient_name: patientNames.get(String(row.patient_id)) ?? '',
  }))

  const month = monthRange(today)
  const lastMonth = previousMonth(today)
  const recent = lastDays(today, 30)
  const sees = { finances, expenses, treatments: seesTreatments, patients: seesPatients }
  const totals = (range: DateRange) => visible(periodTotals({ treatments: named, expenses: expenseRows, outside }, range, today), sees)
  const fixed = monthlyFixedCosts(costs)
  // The same warnings as the Supplies screen
  const suppliesWith = (status: StockStatus) =>
    supplies.filter((row) => stockStatus(row as Partial<Supply>) === status).map((row) => nameOf(row))

  return {
    today,
    clinic,
    sees,
    periods: Object.values(sees).some(Boolean)
      ? {
          this_month: totals(month),
          last_month_same_days: totals(sameDays(month, lastMonth, today).previous),
          last_month: totals(lastMonth),
          last_30_days: totals(recent),
        }
      : null,
    ...(seesSettings && { schedule: clinicSchedule(costs.timeSettings) }),
    ...(finances && { capacity: capacityIn(month, named, costs.timeSettings, today) }),
    ...(seesFixed &&
      seesAssets && {
        fixed_costs: {
          ...fixed,
          per_minute_cents: fixedCostPerMinute(costs),
          items: costs.fixedCosts.map((row) => ({ name: nameOf(row, 'concept'), amount_cents: Number(row.amount_cents) || 0 })),
          assets: costs.assets.map((row) => ({ name: nameOf(row), monthly_cents: assetDepreciation(row) })),
        },
      }),
    ...(seesBreakEven && { break_even: breakEven({ treatments: named, ...costs }, today) }),
    ...(seesServices && {
      services: serviceCosts({ ...costs, services, recipes, supplies }).sort((a, b) => a.name.localeCompare(b.name)),
    }),
    ...(patients && { patients: { total: patients.length } }),
    ...(seesTreatments && { appointments: appointments(named, recent.from) }),
    ...(seesSupplies && {
      supplies: {
        total: supplies.length,
        out: suppliesWith('out'),
        low: suppliesWith('low'),
      },
    }),
    ...(categories && {
      expense_categories: categories
        .filter(isExpenseCategory)
        .map((row) => ({ id: String(row.id), name: categoryPath(row, categories) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }),
  }
}
