import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export type PercentageComparison = {
  change: number | null
  trend: 'up' | 'down' | 'flat' | null
}

export function calculatePercentageChange(
  current: number,
  previous: number,
  precision = 1
): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null
  if (previous === 0) return current === 0 ? 0 : null

  const factor = 10 ** precision
  return Math.round((((current - previous) / Math.abs(previous)) * 100) * factor) / factor
}

export function compareValues(
  current: number,
  previous: number,
  precision = 1
): PercentageComparison {
  const change = calculatePercentageChange(current, previous, precision)
  if (change === null) return { change: null, trend: null }
  if (change === 0) return { change, trend: 'flat' }
  return { change, trend: change > 0 ? 'up' : 'down' }
}

export function calculateWeightedRoi(
  rows: Array<{ revenueCents: number; costCents: number }>
): number | null {
  const totals = rows.reduce(
    (result, row) => ({
      revenueCents: result.revenueCents + Math.max(0, row.revenueCents || 0),
      costCents: result.costCents + Math.max(0, row.costCents || 0),
    }),
    { revenueCents: 0, costCents: 0 }
  )

  if (totals.costCents === 0) return null
  return Math.round((((totals.revenueCents - totals.costCents) / totals.costCents) * 100) * 100) / 100
}

/** Whole calendar months covered by the range, or 0 when it starts or ends mid month. */
function wholeMonthsInRange(from: Date, to: Date): number {
  const lastDayOfEndMonth = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate()
  if (from.getDate() !== 1 || to.getDate() !== lastDayOfEndMonth) return 0
  return Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() + 1)
}

/**
 * Period right before the given one. A month, a quarter or a year is compared with
 * the previous whole month, quarter or year, because they do not have the same days.
 */
export function getPreviousPeriodRange(
  fromIso: string,
  toIso: string
): { from: string; to: string } {
  const from = parseLocalDate(fromIso)
  const to = parseLocalDate(toIso)
  const months = wholeMonthsInRange(from, to)

  if (months > 0) {
    return {
      from: formatDateToISO(new Date(from.getFullYear(), from.getMonth() - months, 1)),
      to: formatDateToISO(new Date(from.getFullYear(), from.getMonth(), 0)),
    }
  }

  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1
  const previousTo = new Date(from)
  previousTo.setDate(previousTo.getDate() - 1)
  const previousFrom = new Date(previousTo)
  previousFrom.setDate(previousFrom.getDate() - Math.max(1, days) + 1)
  return {
    from: formatDateToISO(previousFrom),
    to: formatDateToISO(previousTo),
  }
}

/** Same dates one year before. Whole months stay whole, also around February 29. */
export function getSamePeriodLastYear(
  fromIso: string,
  toIso: string
): { from: string; to: string } {
  const from = parseLocalDate(fromIso)
  const to = parseLocalDate(toIso)
  const lastDayOf = (year: number, month: number) => new Date(year, month + 1, 0).getDate()
  const oneYearBefore = (date: Date, wholeMonth: boolean) => {
    const lastDay = lastDayOf(date.getFullYear() - 1, date.getMonth())
    const day = wholeMonth ? lastDay : Math.min(date.getDate(), lastDay)
    return formatDateToISO(new Date(date.getFullYear() - 1, date.getMonth(), day))
  }
  return {
    from: oneYearBefore(from, false),
    to: oneYearBefore(to, wholeMonthsInRange(from, to) > 0),
  }
}

/** Part of some dates in a monthly amount. It can be a different one in each month (YYYY-MM). */
export function prorateMonthlyAmountForRange(
  monthlyCents: number | ((month: string) => number),
  fromIso: string,
  toIso: string
): number {
  const amountOf = typeof monthlyCents === 'number' ? () => monthlyCents : monthlyCents
  const start = parseLocalDate(fromIso)
  const end = parseLocalDate(toIso)
  if (end < start) return 0

  let total = 0
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
  while (cursor <= end) {
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0)
    const overlapStart = start > monthStart ? start : monthStart
    const overlapEnd = end < monthEnd ? end : monthEnd
    if (overlapStart <= overlapEnd) {
      const coveredDays = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86_400_000) + 1
      total += Math.max(0, amountOf(formatDateToISO(monthStart).slice(0, 7))) * (coveredDays / monthEnd.getDate())
    }
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return Math.round(total)
}

export interface RevenueTreatment {
  status?: string | null
  price_cents?: number | null
  amount_paid_cents?: number | null
  is_paid?: boolean | null
  is_refunded?: boolean | null
}

/** Price of a completed treatment. A refunded one gives nothing: the money went back. */
export function completedBilledRevenueCents(treatment: RevenueTreatment): number {
  if (treatment.status !== 'completed' || treatment.is_refunded === true) return 0
  return Math.max(0, Number(treatment.price_cents) || 0)
}

export function collectedRevenueCents(treatment: RevenueTreatment): number {
  const billed = completedBilledRevenueCents(treatment)
  if (billed === 0) return 0
  const explicitlyPaid = Math.max(0, Number(treatment.amount_paid_cents) || 0)
  if (explicitlyPaid > 0) return Math.min(explicitlyPaid, billed)
  return treatment.is_paid ? billed : 0
}

/** What the form has before anyone chooses a category, so it says nothing about the expense. */
export const isUnchosenCategory = (name: string | null | undefined) =>
  /^(otros?|others?)?$/i.test(String(name || '').trim())

export function normalizeCostCategory(value: string | null | undefined): string {
  const original = String(value || '').trim()
  const normalized = original
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  const mappings: Array<[RegExp, string]> = [
    [/salar|sueldo|nomina|personal|honorario|seguro social|\bimss\b|infonavit/, 'Nómina'],
    [/renta|\brent\b|alquiler|arrendamiento/, 'Renta'],
    [/marketing|publicidad|anuncio|promocion|advertising/, 'Marketing'],
    [/agua|electric|\bluz\b|internet|telefono|servicios? publico|utilities/, 'Servicios'],
    [/mantenimiento|reparacion|maintenance/, 'Mantenimiento'],
    [/aseo|limpieza|cleaning/, 'Limpieza'],
    [/insumo|material|laboratorio|lab_fees|proveedor|supplies/, 'Insumos'],
    [/seguro|insurance/, 'Seguros'],
    [/software|suscripcion/, 'Software'],
  ]

  return mappings.find(([pattern]) => pattern.test(normalized))?.[1] || original || 'Sin categoría'
}
