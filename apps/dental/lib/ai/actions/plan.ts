/**
 * Works out what an action would change, from its parameters and the current rows. Pure functions.
 *
 * The card shows `preview` and the confirmation saves `writes`. Both come from the same plan,
 * so what the person reads is what gets saved.
 */
import { hasUnchosenWeek } from '@/app/api/settings/time/time-settings-record'
import { calcularPrecioFinal, calculateRequiredMargin } from '@/lib/calc/tarifa'
import { normalizeText } from '../data-tools/values'
import { cents, isCalendarDay, round2, type Row } from '../snapshot/rows'
import {
  clinicSchedule,
  fixedCostPerMinute,
  serviceCosts,
  type CostInputs,
  type Schedule,
  type ServiceCost,
} from '../snapshot/service-costs'
import type { ActionParams } from '../types'
import type { ActionChange, ActionPreview, ChangeValue } from './changes'

export type ActionErrorCode =
  | 'SERVICE_NOT_FOUND'
  | 'INVALID_PRICE'
  | 'NO_CHANGES'
  | 'NO_COST'
  | 'CATEGORY_NOT_FOUND'
  | 'INVALID_AMOUNT'
  | 'INVALID_DATE'
  | 'INVALID_SCHEDULE'
  | 'SCHEDULE_INCOMPLETE'
  | 'INVALID_PARAMETERS'
  | 'DATA_CHANGED'
  | 'SAVE_FAILED'
  | 'PARTIALLY_SAVED'

/** The message is for the model and the log. The person reads the translation of the code */
export class ActionError extends Error {
  constructor(
    public code: ActionErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'ActionError'
  }
}

export type PlannedWrite =
  | { table: string; id: string; patch: Row; undo: Row; insert?: undefined }
  | { table: string; insert: Row; id?: undefined; patch?: undefined; undo?: undefined }

export interface ActionPlan {
  preview: ActionPreview
  writes: PlannedWrite[]
  /** Values before and after, for whoever calls the API without the card */
  before?: Row | null
  after?: Row
}

export type PriceRows = CostInputs & { services: Row[]; recipes: Row[]; supplies: Row[] }

// Limits of the Services screen
const MAX_PRICE_CENTS = 2_147_483_647
const MAX_MARKUP_PCT = 999.99

const money = (amount: number): ChangeValue => ({ kind: 'money', cents: amount })
const percent = (value: number): ChangeValue => ({ kind: 'percent', value })
const number = (value: number): ChangeValue => ({ kind: 'number', value })
const text = (value: string): ChangeValue => ({ kind: 'text', text: value })

const patchOf = (table: string, row: Row, patch: Row): PlannedWrite => ({
  table,
  id: String(row.id),
  patch,
  undo: Object.fromEntries(Object.keys(patch).map((field) => [field, row[field] ?? null])),
})

const hasDiscount = (service: ServiceCost) => service.discount_type !== 'none' && service.discount_value > 0

function findService(id: string, rows: PriceRows): { row: Row; service: ServiceCost } {
  const row = rows.services.find((service) => String(service.id) === id)
  if (!row) {
    throw new ActionError('SERVICE_NOT_FOUND', `This clinic has no service with id ${id}. Look it up and use its id.`)
  }
  return { row, service: serviceCosts({ ...rows, services: [row] })[0] }
}

function assertPrice(price: number, names = '') {
  if (!Number.isSafeInteger(price) || price <= 0 || price > MAX_PRICE_CENTS) {
    throw new ActionError('INVALID_PRICE', `The price must be more than 0. ${names}`.trim())
  }
}

/** Percentage over the cost, the way the service form saves it */
function savedMarkup(cost: number, price: number): Row {
  if (cost <= 0) return {}
  const markup = Math.round(calculateRequiredMargin(cost, price) * 1000) / 10
  return { margin_pct: Math.min(MAX_MARKUP_PCT, Math.max(0, markup)) }
}

/** The person names the price the patient pays, so a promotion on top of it ends */
const finalPrice = (service: ServiceCost, price: number): Row => ({
  price_cents: price,
  original_price_cents: price,
  final_price_with_discount_cents: price,
  discount_type: 'none',
  discount_value: 0,
  discount_reason: null,
  ...savedMarkup(service.total_cost_cents, price),
})

/** Same price for the patient with the promotion still on: only the price before discount moves */
function priceWithPromotion(service: ServiceCost, price: number): Row {
  let original = price
  if (hasDiscount(service)) {
    original =
      service.discount_type === 'percentage'
        ? Math.round(price / (1 - service.discount_value / 100))
        : price + Math.round(service.discount_value * 100)
  }
  return {
    price_cents: price,
    original_price_cents: original,
    final_price_with_discount_cents: price,
    ...savedMarkup(service.total_cost_cents, price),
  }
}

const endOfPromotion = (service: ServiceCost): ActionChange[] =>
  hasDiscount(service)
    ? [
        {
          field: 'discount',
          before: { kind: 'discount', type: service.discount_type, value: service.discount_value },
          after: { kind: 'discount', type: 'none', value: 0 },
        },
      ]
    : []

const markupOver = (cost: number, price: number) => percent(round2(((price - cost) / cost) * 100))

export function planPrice(params: ActionParams['update_service_price'], rows: PriceRows): ActionPlan {
  const { row, service } = findService(params.service_id, rows)
  const price = Number(params.new_price_cents)
  assertPrice(price)
  if (price === service.price_cents && !hasDiscount(service)) {
    throw new ActionError('NO_CHANGES', `${service.name} already costs that.`)
  }
  const cost = service.total_cost_cents
  return {
    preview: {
      subject: service.name,
      changes: [
        { field: 'price', before: money(service.price_cents), after: money(price) },
        ...endOfPromotion(service),
        ...(cost > 0
          ? [{ field: 'markup', before: markupOver(cost, service.price_cents), after: markupOver(cost, price), effect: true } as const]
          : []),
      ],
    },
    writes: [patchOf('services', row, finalPrice(service, price))],
  }
}

export function planMargin(params: ActionParams['adjust_service_margin'], rows: PriceRows): ActionPlan {
  const { row, service } = findService(params.service_id, rows)
  const target = Number(params.target_margin_pct)
  if (!Number.isFinite(target) || target < 0 || target > MAX_MARKUP_PCT) {
    throw new ActionError('INVALID_PARAMETERS', `The percentage over the cost must be between 0 and ${MAX_MARKUP_PCT}.`)
  }
  const cost = service.total_cost_cents
  if (cost <= 0) {
    throw new ActionError('NO_COST', `${service.name} has no cost yet: set its supplies, the fixed costs and the schedule first.`)
  }
  const price = calcularPrecioFinal(cost, target)
  assertPrice(price)
  if (price === service.price_cents && !hasDiscount(service)) {
    throw new ActionError('NO_CHANGES', `${service.name} already has that percentage over its cost.`)
  }
  return {
    preview: {
      subject: service.name,
      changes: [
        { field: 'markup', before: markupOver(cost, service.price_cents), after: percent(target) },
        { field: 'price', before: money(service.price_cents), after: money(price) },
        ...endOfPromotion(service),
        { field: 'cost', after: money(cost), effect: true },
      ],
    },
    writes: [patchOf('services', row, { ...finalPrice(service, price), margin_pct: target })],
  }
}

export function planBulkPrices(params: ActionParams['bulk_update_prices'], rows: PriceRows): ActionPlan {
  const value = Number(params.change_value)
  if (!Number.isFinite(value) || !['percentage', 'fixed'].includes(params.change_type)) {
    throw new ActionError('INVALID_PARAMETERS', 'change_type must be percentage or fixed, and change_value a number.')
  }

  const ids = params.service_ids?.length ? new Set(params.service_ids.map(String)) : null
  const known = new Set(rows.services.map((row) => String(row.id)))
  const missing = Array.from(ids ?? []).filter((id) => !known.has(id))
  if (missing.length > 0) {
    throw new ActionError('SERVICE_NOT_FOUND', `This clinic has no service with id ${missing.join(', ')}.`)
  }
  const category = params.category ? normalizeText(params.category) : null
  const selected = rows.services.filter(
    (row) =>
      cents(row.price_cents) > 0 &&
      (!ids || ids.has(String(row.id))) &&
      (!category || normalizeText(row.category) === category)
  )
  if (selected.length === 0) {
    const categories = Array.from(new Set(rows.services.map((row) => String(row.category || '')).filter(Boolean)))
    throw new ActionError('SERVICE_NOT_FOUND', `No service with a price matches. Categories: ${categories.join(', ')}.`)
  }

  const services = serviceCosts({ ...rows, services: selected })
  const priced = services.map((service) => ({
    service,
    price: Math.round(
      params.change_type === 'percentage' ? service.price_cents * (1 + value / 100) : service.price_cents + value
    ),
  }))
  const impossible = priced.filter(({ price }) => price <= 0 || price > MAX_PRICE_CENTS)
  if (impossible.length > 0) assertPrice(0, `Check: ${impossible.map(({ service }) => service.name).join(', ')}.`)

  const changed = priced.map((entry, index) => ({ ...entry, row: selected[index] })).filter(
    ({ service, price }) => price !== service.price_cents
  )
  if (changed.length === 0) throw new ActionError('NO_CHANGES', 'No price would change.')

  const updates = changed.map(({ row, service, price }) => ({ row, patch: priceWithPromotion(service, price) }))
  const changes: ActionChange[] = changed.map(({ service, price }) => ({
    field: 'price',
    label: service.name,
    before: money(service.price_cents),
    after: money(price),
  }))
  if (updates.some(({ patch }) => patch.margin_pct !== undefined)) {
    changes.push({ field: 'markup', after: { kind: 'note', key: 'followsPrice' }, effect: true })
  }

  return {
    preview: { changes },
    writes: updates.map(({ row, patch }) => patchOf('services', row, patch)),
  }
}

export const isExpenseCategory = (row: Row) => row.entity_type === 'expense' && row.is_active !== false

const categoryName = (row: Row) => String(row.display_name || row.name || '')

const parentOf = (row: Row, categories: Row[]) =>
  row.parent_id ? categories.find((category) => category.id === row.parent_id) : undefined

/** "Servicios / Electricidad", the way the card shows it */
export function categoryPath(row: Row, categories: Row[]): string {
  const parent = parentOf(row, categories)
  return parent ? `${categoryName(parent)} / ${categoryName(row)}` : categoryName(row)
}

export function planExpense(params: ActionParams['create_expense'], rows: { categories: Row[] }): ActionPlan {
  const amount = Number(params.amount_cents)
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new ActionError('INVALID_AMOUNT', 'amount_cents must be a whole number of cents, more than 0.')
  }
  const day = String(params.expense_date ?? '').slice(0, 10)
  if (!isCalendarDay(day)) throw new ActionError('INVALID_DATE', `"${day}" is not a date. Use YYYY-MM-DD.`)
  const description = String(params.description ?? '').trim()
  if (!description) throw new ActionError('INVALID_PARAMETERS', 'The expense needs a description.')

  const categories = rows.categories.filter(isExpenseCategory)
  const chosen = categories.find((row) => String(row.id) === params.category_id)
  if (!chosen) {
    throw new ActionError('CATEGORY_NOT_FOUND', 'That is not an expense category of this clinic. Use an id of the list.')
  }
  const parent = parentOf(chosen, categories)
  const category = parent ?? chosen

  return {
    preview: {
      changes: [
        { field: 'amount', after: money(amount) },
        { field: 'category', after: text(categoryPath(chosen, categories)) },
        { field: 'description', after: text(description) },
        { field: 'date', after: { kind: 'date', day } },
      ],
    },
    writes: [
      {
        table: 'expenses',
        insert: {
          amount_cents: amount,
          category: categoryName(category),
          ...(parent ? { subcategory: categoryName(chosen) } : {}),
          category_id: String(category.id),
          description,
          expense_date: day,
          is_recurring: false,
          is_variable: false,
          auto_processed: false,
        },
      },
    ],
  }
}

export function planTime(params: ActionParams['update_time_settings'], rows: CostInputs): ActionPlan {
  const { work_days, hours_per_day, real_productivity_pct } = params
  const outside = (value: number | undefined, min: number, max: number) =>
    value !== undefined && !(Number.isFinite(value) && value >= min && value <= max)
  if (
    outside(work_days, 1, 31) ||
    (work_days !== undefined && !Number.isInteger(work_days)) ||
    outside(hours_per_day, 1, 24) ||
    outside(real_productivity_pct, 1, 100)
  ) {
    throw new ActionError('INVALID_SCHEDULE', 'Use 1 to 31 days, 1 to 24 hours and 1 to 100 percent.')
  }

  const current = rows.timeSettings ? clinicSchedule(rows.timeSettings) : null
  if (!current && (work_days === undefined || hours_per_day === undefined || real_productivity_pct === undefined)) {
    throw new ActionError(
      'SCHEDULE_INCOMPLETE',
      'The clinic has no schedule yet. Ask for the days a month, the hours a day and the productive percentage.'
    )
  }

  const changes: ActionChange[] = []
  const patch: Row = {}
  if (work_days !== undefined && work_days !== current?.work_days) {
    changes.push({ field: 'work_days', ...(current && { before: number(current.work_days) }), after: number(work_days) })
    Object.assign(patch, { work_days, working_days_per_month: work_days })
  }
  if (hours_per_day !== undefined && hours_per_day !== current?.hours_per_day) {
    changes.push({ field: 'hours_per_day', ...(current && { before: number(current.hours_per_day) }), after: number(hours_per_day) })
    Object.assign(patch, { hours_per_day })
  }
  if (real_productivity_pct !== undefined && real_productivity_pct !== current?.productivity_pct) {
    changes.push({ field: 'productivity', ...(current && { before: percent(current.productivity_pct) }), after: percent(real_productivity_pct) })
    Object.assign(patch, { real_pct: real_productivity_pct / 100, real_hours_percentage: real_productivity_pct / 100 })
  }
  if (changes.length === 0) throw new ActionError('NO_CHANGES', 'The schedule already has those values.')
  // The names saved above say that somebody chose the week, and a migration put this one there
  if (hasUnchosenWeek(rows.timeSettings)) patch.working_days_config = null

  const nextRow = { ...rows.timeSettings, ...patch }
  const next = clinicSchedule(nextRow)!
  changes.push(
    {
      field: 'effective_minutes',
      ...(current && { before: number(Math.round(current.effective_minutes)) }),
      after: number(Math.round(next.effective_minutes)),
      effect: true,
    },
    {
      field: 'cost_per_minute',
      ...(current && { before: money(fixedCostPerMinute(rows)) }),
      after: money(fixedCostPerMinute({ ...rows, timeSettings: nextRow })),
      effect: true,
    }
  )
  return {
    preview: { changes },
    before: current && scheduleFacts(current),
    after: scheduleFacts(next),
    writes: [
      rows.timeSettings
        ? patchOf('settings_time', rows.timeSettings, patch)
        : { table: 'settings_time', insert: patch },
    ],
  }
}

const scheduleFacts = (schedule: Schedule): Row => ({
  work_days: schedule.work_days,
  hours_per_day: schedule.hours_per_day,
  real_productivity_pct: schedule.productivity_pct,
  effective_minutes_month: Math.round(schedule.effective_minutes),
})

/** True when the data still gives what the card showed */
export function sameChanges(shown: ActionChange[], now: ActionChange[]): boolean {
  const key = (changes: ActionChange[]) =>
    JSON.stringify(
      changes.map(({ field, label, before, after }) => [field, label ?? null, sorted(before), sorted(after)])
    )
  return key(shown) === key(now)
}

const sorted = (value: ChangeValue | undefined) =>
  value ? Object.entries(value).sort(([a], [b]) => a.localeCompare(b)) : null
