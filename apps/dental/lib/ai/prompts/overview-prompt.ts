/** The clinic's numbers, as the part of Lara's system prompt that changes with every question */
import { formatCurrency } from '@/lib/money'
import type { Capacity } from '../snapshot/capacity'
import type { Appointment, ClinicOverview, VisibleTotals } from '../snapshot/overview'
import { round2 } from '../snapshot/rows'
import type { ServiceCost } from '../snapshot/service-costs'

type Money = (cents: number) => string

const pct = (value: number | null | undefined) => (value === null || value === undefined ? 'not available' : `${value}%`)

/** Texts come from records people type, some of them from the public booking page */
export const label = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 80) || 'no name'

function periodsSection({ periods, sees }: ClinicOverview, money: Money): string {
  if (!periods) return ''
  const columns = [periods.this_month, periods.last_month_same_days, periods.last_month, periods.last_30_days]
  const row = (name: string, value: (totals: VisibleTotals) => string | number | undefined) =>
    `| ${name} | ${columns.map((totals) => value(totals) ?? '').join(' | ')} |`
  const amount = (value: number | undefined) => (value === undefined ? undefined : money(value))

  const lines = [
    '| | This month | Last month until the same day | Last month | Last 30 days |',
    '|---|---|---|---|---|',
    row('Dates', (totals) => `${totals.from} to ${totals.to}`),
  ]
  if (sees.finances) {
    lines.push(
      row('Income (money received, by treatment date)', (totals) => amount(totals.income_cents)),
      row('Billed (price of completed treatments)', (totals) => amount(totals.billed_cents)),
      row('Billed and not collected yet', (totals) => amount(totals.uncollected_cents)),
      row('Materials of the completed treatments', (totals) => amount(totals.materials_cents)),
      row('Billed - materials', (totals) => amount(totals.gross_profit_cents))
    )
  }
  if (sees.expenses) lines.push(row('Recorded expenses', (totals) => amount(totals.expenses_cents)))
  if (sees.finances && sees.expenses) {
    lines.push(
      row('Lab and specialists of the charged treatments that nobody wrote in the expenses', (totals) => amount(totals.unrecorded_outside_cents)),
      row('Profit, "Ganancia real" (income - expenses - lab and specialists not written down)', (totals) => amount(totals.profit_cents)),
      row('Profit over income', (totals) => pct(totals.profit_margin_pct))
    )
  }
  if (sees.treatments) {
    lines.push(
      row('Completed treatments (refunded included)', (totals) => totals.treatments?.completed),
      row('Refunded', (totals) => totals.treatments?.refunded),
      row('Still pending or scheduled', (totals) => totals.treatments?.pending),
      row('Cancelled', (totals) => totals.treatments?.cancelled)
    )
  }
  if (sees.patients) {
    lines.push(
      row('Patients attended', (totals) => totals.patients?.attended),
      row('New patients (first completed treatment)', (totals) => totals.patients?.new)
    )
  }

  const byCategory = (totals: VisibleTotals) =>
    (totals.expenses_by_category ?? []).map((item) => `${label(item.category || 'no category')} ${money(item.amount_cents)}`).join(', ') || 'none'
  const byService = (totals: VisibleTotals) =>
    (totals.services ?? [])
      .map((item) => `${label(item.service_name)}: ${item.count} sold, billed ${money(item.billed_cents)}, cost ${money(item.cost_cents)}, profit ${money(item.profit_cents)}`)
      .join('\n  - ')

  return [
    '### TOTALS (the same the panel shows. "This month" is the panel\'s default)',
    ...lines,
    ...(sees.expenses
      ? ['', `Expenses by category, this month: ${byCategory(periods.this_month)}`, `Expenses by category, last month: ${byCategory(periods.last_month)}`]
      : []),
    ...(sees.finances
      ? [
          '',
          `What each service left, best profit first (cost of the day it was done. A refunded one is not sold and adds only its cost):`,
          `- This month:\n  - ${byService(periods.this_month) || 'nothing yet'}`,
          `- Last month:\n  - ${byService(periods.last_month) || 'nothing'}`,
        ]
      : []),
  ].join('\n')
}

function serviceLine(service: ServiceCost, money: Money): string {
  const promotion =
    service.discount_type !== 'none' && service.discount_value > 0
      ? `, promotion of ${service.discount_type === 'percentage' ? `${service.discount_value}%` : money(Math.round(service.discount_value * 100))} over a list price of ${money(service.original_price_cents ?? service.price_cents)}`
      : ''
  const price = service.has_price ? `${money(service.price_cents)}${promotion}` : 'not set'
  return (
    `- **${label(service.name)}** (id ${service.id}): price ${price}. ${service.est_minutes} min. ` +
    `Cost ${money(service.total_cost_cents)} = time ${money(service.fixed_cost_cents)} + ${service.supplies_count} supplies ${money(service.variable_cost_cents)}. ` +
    `Profit ${money(service.profit_cents)}. Percentage over the cost ${pct(service.markup_pct)}. Over the price ${pct(service.margin_on_price_pct)}`
  )
}

function appointmentLine(item: Appointment, money: Money): string {
  const state = item.refunded ? 'completed and REFUNDED' : item.status
  const payment =
    item.status !== 'completed' || item.refunded
      ? ''
      : item.paid_cents >= item.price_cents
        ? ', paid'
        : item.paid_cents > 0
          ? `, paid ${money(item.paid_cents)} of ${money(item.price_cents)}`
          : ', not paid yet'
  return `- ${item.date} ${item.time ?? 'no time'}: ${label(item.patient)}, ${label(item.service)}, ${state}${payment}`
}

const patientsPerDay = ({ visits, work_days }: Capacity) =>
  ` Patients per day: ${round2(visits / work_days)} (visits ${visits} / work days so far ${work_days}). A visit is one patient on one day, so whoever came on 5 days counts 5 times.`

export function buildOverviewPrompt(overview: ClinicOverview): string {
  const money: Money = (cents) => formatCurrency(cents, overview.clinic)
  const { schedule, capacity, fixed_costs: fixed, break_even: even, services, patients, appointments, supplies, sees } = overview
  const categories = overview.expense_categories

  const hidden = [
    !sees.finances && 'income, profit and financial reports',
    !sees.expenses && 'expenses',
    !fixed && 'fixed costs and equipment',
    !even && 'the break-even point',
    schedule === undefined && 'the work schedule',
    !services && 'services and prices',
    !sees.treatments && 'treatments and appointments',
    !sees.patients && 'patients',
    !supplies && 'supplies',
  ].filter(Boolean)

  const sections = [
    `## THE CLINIC TODAY\n\n**${label(overview.clinic.name)}**. Today is ${overview.today}. Currency: ${overview.clinic.currency}.`,
    hidden.length > 0 &&
      `### WHAT THIS PERSON MAY NOT SEE\n${hidden.join(', ')}. The screens deny it to them, so you do too: say they do not have permission and that the owner of the clinic can give it. Never estimate it from other data.`,
    periodsSection(overview, money),
    schedule !== undefined &&
      (schedule
        ? `### WORK SCHEDULE\n${schedule.work_days} days a month x ${schedule.hours_per_day} hours x ${schedule.productivity_pct}% productive = ${Math.round(schedule.effective_minutes)} productive minutes a month.`
        : '### WORK SCHEDULE\nNot configured yet, so there is no cost per minute.'),
    capacity &&
      `### TIME USED THIS MONTH\n${capacity.used_pct}% of the productive time of the month so far went into completed treatments (${capacity.used_minutes} of ${capacity.available_minutes} productive minutes).${sees.patients ? patientsPerDay(capacity) : ''}`,
    fixed &&
      [
        '### MONTHLY FIXED COSTS',
        `Total ${money(fixed.total_cents)} = fixed costs ${money(fixed.manual_cents)} + depreciation of equipment ${money(fixed.depreciation_cents)}. Cost of a productive minute: ${money(fixed.per_minute_cents)}.`,
        ...fixed.items.map((item) => `- ${label(item.name)}: ${money(item.amount_cents)}`),
        ...fixed.assets.map((item) => `- Depreciation of ${label(item.name)}: ${money(item.monthly_cents)}`),
      ].join('\n'),
    even &&
      [
        '### BREAK-EVEN POINT (a full month)',
        even.revenue_needed_cents === null
          ? 'It cannot be reached: the materials cost as much as the prices.'
          : `Income needed: ${money(even.revenue_needed_cents)} = ${money(even.fixed_total_cents)} of fixed costs and depreciation / ${even.contribution_margin_pct}% that is left after materials.`,
        even.variable_cost_source === 'last_90_days'
          ? `Materials were ${even.variable_cost_pct}% of the price in the ${even.treatments_used} completed treatments of the last 90 days, refunded ones included.`
          : `There are no completed treatments in the last 90 days, so the app assumes that materials take ${even.variable_cost_pct}%. Say it is an assumption.`,
        even.treatments_needed && even.average_treatment_cents
          ? `At the average price of the ones that were not refunded (${money(even.average_treatment_cents)}) that is about ${even.treatments_needed} treatments a month.`
          : '',
        overview.periods?.this_month.income_cents !== undefined
          ? `Income so far this month: ${money(overview.periods.this_month.income_cents)}.`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    services && `### SERVICES (${services.length})\n${services.map((service) => serviceLine(service, money)).join('\n') || 'None yet.'}`,
    appointments &&
      `### APPOINTMENTS OF THE LAST 30 DAYS AND THE NEXT ONES (newest first, ${appointments.length} at most 50)\n${appointments.map((item) => appointmentLine(item, money)).join('\n') || 'None.'}`,
    patients && `### PATIENTS\n${patients.total} registered. Search them to answer about anyone in particular.`,
    supplies &&
      `### SUPPLIES\n${supplies.total} registered. Out of stock: ${supplies.out.map(label).join(', ') || 'none'}. Below their minimum: ${supplies.low.map(label).join(', ') || 'none'}.`,
    categories &&
      `### EXPENSE CATEGORIES (for create_expense)\n${categories.map((item) => `- ${label(item.name)}: ${item.id}`).join('\n')}`,
  ]
  return sections.filter(Boolean).join('\n\n')
}
