/**
 * The read-only analyses Lara can run. Pure functions: they get the rows and return data.
 * Sales are the completed, non refunded treatments, with the panel's definition of income.
 */
import { DEFAULT_MIN_STOCK, stockStatus, type StockStatus } from '@/app/supplies/components/supply-row'
import { sameDays } from '@/lib/calc/comparison'
import { calculatePercentageChange, completedBilledRevenueCents } from '@/lib/calc/metrics'
import type { OutsideLine } from '@/lib/calc/outside-lines'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { calcularPrecioFinal } from '@/lib/calc/tarifa'
import { parseLocalDate } from '@/lib/date-utils'
import type { Supply } from '@/lib/types'
import { inRange, lastDays, periodTotals, treatmentIncome, type DateRange } from '../snapshot/period-totals'
import { dayOf, round2, type Row } from '../snapshot/rows'
import { serviceCosts, type CostInputs } from '../snapshot/service-costs'
import type { ActionParams } from '../types'

const DAY_MS = 86_400_000

const percentOf = (part: number, total: number): number | null =>
  total > 0 ? Math.round((part / total) * 1000) / 10 : null

const soldIn = (treatments: Row[], range: DateRange) =>
  treatments.filter((row) => row.status === 'completed' && !row.is_refunded && inRange(dayOf(row.treatment_date), range))

const incomeIn = (treatments: Row[], range: DateRange) =>
  soldIn(treatments, range).reduce((total, row) => total + treatmentIncome(row), 0)

/** Same rounding as the real price change */
export function changedPrice(price: number, type: 'percentage' | 'fixed', value: number): number {
  return Math.max(0, Math.round(type === 'percentage' ? price * (1 + value / 100) : price + value))
}

type PriceRows = CostInputs & { services: Row[]; recipes: Row[]; supplies: Row[] }

export function simulatePrices(
  params: ActionParams['simulate_price_change'],
  rows: PriceRows & { treatments: Row[] },
  today: string
) {
  const range = lastDays(today, 30)
  const services = serviceCosts({
    ...rows,
    services: rows.services.filter((row) => !params.service_id || String(row.id) === params.service_id),
  })
  const ids = new Set(services.map((service) => service.id))
  const sold = soldIn(rows.treatments, range).filter((row) => ids.has(String(row.service_id)))
  const change = (price: number) => changedPrice(price, params.change_type, Number(params.change_value))
  const before = sold.reduce((total, row) => total + completedBilledRevenueCents(row), 0)
  const after = sold.reduce((total, row) => total + change(completedBilledRevenueCents(row)), 0)
  const markup = (cost: number, price: number) => (cost > 0 ? round2(((price - cost) / cost) * 100) : null)

  return {
    ...range,
    before: { total_monthly_revenue_cents: before, services_count: services.length, total_treatments: sold.length },
    after: {
      total_monthly_revenue_cents: after,
      revenue_change_cents: after - before,
      revenue_change_pct: before > 0 ? calculatePercentageChange(after, before) : null,
    },
    simulation_by_service: services
      .filter((service) => service.has_price)
      .map((service) => {
        const price = change(service.price_cents)
        return {
          service_id: service.id,
          service_name: service.name,
          treatment_count: sold.filter((row) => String(row.service_id) === service.id).length,
          current_price_cents: service.price_cents,
          new_price_cents: price,
          fixed_cost_cents: service.fixed_cost_cents,
          variable_cost_cents: service.variable_cost_cents,
          total_cost_cents: service.total_cost_cents,
          current_profit_per_treatment_cents: service.profit_cents,
          new_profit_per_treatment_cents: price - service.total_cost_cents,
          current_margin_pct: markup(service.total_cost_cents, service.price_cents),
          new_margin_pct: markup(service.total_cost_cents, price),
        }
      }),
  }
}

export function forecastIncome(params: { days?: number }, treatments: Row[], today: string) {
  const days = params.days ?? 30
  const window = lastDays(today, 90)
  const first = soldIn(treatments, window).reduce<string | null>((earliest, row) => {
    const day = dayOf(row.treatment_date)
    return !earliest || day < earliest ? day : earliest
  }, null)
  // A clinic that started last week has a week of history, not 90 days of zeros
  const startedBefore = treatments.some((row) => row.status === 'completed' && dayOf(row.treatment_date) < window.from)
  const from = first && !startedBefore ? first : window.from
  const history = { from, to: today }
  const historyDays = Math.round((parseLocalDate(today).getTime() - parseLocalDate(from).getTime()) / DAY_MS) + 1
  const income = incomeIn(treatments, history)
  const last30 = lastDays(today, 30)
  const previous30 = { from: lastDays(today, 60).from, to: lastDays(today, 31).from }
  const last = incomeIn(treatments, last30)
  const previous = incomeIn(treatments, previous30)

  return {
    ...history,
    days,
    history_days: historyDays,
    treatments: soldIn(treatments, history).length,
    income_cents: income,
    daily_cents: Math.round(income / historyDays),
    projected_cents: Math.round((income / historyDays) * days),
    last_30_cents: last,
    previous_30_cents: previous,
    change_pct: calculatePercentageChange(last, previous),
  }
}

export function lowMarkupServices(params: { min_margin_pct?: number }, rows: PriceRows) {
  const min = params.min_margin_pct ?? 30
  const services = serviceCosts(rows).filter((service) => service.has_price)
  return {
    min_pct: min,
    total: services.length,
    low: services
      .filter((service) => service.markup_pct !== null && service.markup_pct < min)
      .sort((a, b) => a.markup_pct! - b.markup_pct!)
      .map((service) => ({
        name: service.name,
        price_cents: service.price_cents,
        cost_cents: service.total_cost_cents,
        markup_pct: service.markup_pct!,
        suggested_price_cents: calcularPrecioFinal(service.total_cost_cents, min),
      })),
    without_cost: services.filter((service) => service.markup_pct === null).map((service) => service.name),
  }
}

export function patientRetention(
  params: { period_days?: number },
  rows: { patients: Row[]; treatments: Row[] },
  today: string
) {
  const range = lastDays(today, params.period_days ?? 90)
  const visits = new Map<string, Set<string>>()
  for (const treatment of rows.treatments) {
    const day = dayOf(treatment.treatment_date)
    if (treatment.status !== 'completed' || !treatment.patient_id || !inRange(day, range)) continue
    const patient = String(treatment.patient_id)
    visits.set(patient, (visits.get(patient) ?? new Set()).add(day))
  }
  const first = firstTreatmentDateByPatient(rows.treatments, today)
  const counts = Array.from(visits.values(), (days) => days.size)
  const isNew = (patient: string) => inRange(first.get(patient) ?? '', range)
  const newPatients = Array.from(visits.keys()).filter(isNew).length

  return {
    ...range,
    total: rows.patients.length,
    attended: visits.size,
    attended_pct: percentOf(visits.size, rows.patients.length),
    new: newPatients,
    returning: visits.size - newPatients,
    returning_pct: percentOf(visits.size - newPatients, visits.size),
    one_visit: counts.filter((count) => count === 1).length,
    two_or_three: counts.filter((count) => count === 2 || count === 3).length,
    four_or_more: counts.filter((count) => count >= 4).length,
  }
}

export function suppliesToBuy(
  params: { days_ahead?: number },
  rows: { supplies: Row[]; recipes: Row[]; treatments: Row[] },
  today: string
) {
  const daysAhead = params.days_ahead ?? 30
  const range = lastDays(today, 30)
  const used = new Map<string, number>()
  // A refunded treatment used its supplies all the same
  const done = rows.treatments.filter((row) => row.status === 'completed' && inRange(dayOf(row.treatment_date), range))
  for (const treatment of done) {
    for (const item of rows.recipes) {
      if (String(item.service_id) !== String(treatment.service_id)) continue
      const supply = String(item.supply_id)
      used.set(supply, (used.get(supply) ?? 0) + (Number(item.qty) || 0))
    }
  }

  const items = rows.supplies.map((supply) => {
    const stock = Number(supply.stock_quantity) || 0
    const minimum = Number(supply.min_stock_alert ?? DEFAULT_MIN_STOCK) || 0
    const usage = used.get(String(supply.id)) ?? 0
    const daysLeft = usage > 0 ? Math.floor(stock / (usage / 30)) : null
    const needed = Math.ceil((usage / 30) * daysAhead)
    // The same warning as the Supplies screen. A zero without one is a supply that nobody counted
    const warning = stockStatus(supply as Partial<Supply>)
    const isRunningOut = stock > 0 && daysLeft !== null && daysLeft < daysAhead
    const status: StockStatus | 'running_out' = warning === 'ok' && isRunningOut ? 'running_out' : warning
    return {
      name: String(supply.name ?? ''),
      stock,
      used: usage,
      days_left: stock <= 0 ? null : daysLeft,
      status,
      to_buy: Math.max(0, Math.max(needed, minimum) - stock),
    }
  })
  const order = { out: 0, low: 1, running_out: 2, ok: 3 }
  return {
    days_ahead: daysAhead,
    total: items.length,
    items: items
      .filter((item) => item.status !== 'ok')
      .sort((a, b) => order[a.status] - order[b.status] || (a.days_left ?? Infinity) - (b.days_left ?? Infinity)),
  }
}

export type ComparedMetric = 'income' | 'expenses' | 'unrecorded_outside' | 'profit' | 'treatments' | 'patients_attended' | 'patients_new'

const METRICS: Record<NonNullable<ActionParams['compare_periods']['metrics']>[number], ComparedMetric[]> = {
  revenue: ['income'],
  expenses: ['expenses'],
  treatments: ['treatments'],
  patients: ['patients_attended', 'patients_new'],
}

export function comparePeriods(
  params: ActionParams['compare_periods'],
  rows: { treatments: Row[]; expenses: Row[]; outside?: OutsideLine[] },
  today: string
) {
  const older = { from: params.period1_start, to: params.period1_end }
  const newer = { from: params.period2_start, to: params.period2_end }
  // Same days as the panel: the one that goes by decides where the other one is cut
  const isNewerOver = newer.to < today
  const { current, previous } = isNewerOver ? sameDays(older, newer, today) : sameDays(newer, older, today)
  const [first, second] = isNewerOver ? [current, previous] : [previous, current]
  const wanted = params.metrics?.length ? params.metrics.flatMap((metric) => METRICS[metric] ?? []) : null
  const values = (range: DateRange): Record<ComparedMetric, number> => {
    const totals = periodTotals(rows, range, today)
    return {
      income: totals.income_cents,
      expenses: totals.expenses_cents ?? 0,
      unrecorded_outside: totals.unrecorded_outside_cents ?? 0,
      profit: totals.profit_cents ?? 0,
      treatments: totals.treatments.completed,
      patients_attended: totals.patients.attended,
      patients_new: totals.patients.new,
    }
  }
  const before = values(first)
  const after = values(second)
  const all: ComparedMetric[] = ['income', 'expenses', 'unrecorded_outside', 'profit', 'treatments', 'patients_attended', 'patients_new']

  return {
    first,
    second,
    metrics: all
      .filter((metric) => !wanted || wanted.includes(metric))
      // Without it the profit would not add up, and with nothing pending there is nothing to say
      .filter((metric) => metric !== 'unrecorded_outside' || before[metric] > 0 || after[metric] > 0)
      .map((metric) => ({
        metric,
        before: before[metric],
        after: after[metric],
        change_pct: calculatePercentageChange(after[metric], before[metric]),
      })),
  }
}
