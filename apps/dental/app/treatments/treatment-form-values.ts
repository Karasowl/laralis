import { z } from 'zod'
import {
  calcularPrecioFinal,
  calculateBaseCost,
  calculateFixedCost,
  calculateRequiredMargin,
} from '@/lib/calc/tarifa'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { centsToPesos, pesosToCents } from '@/lib/money'
import { withSeen } from '@/lib/patients/changed-meanwhile'
import { getLocalDateISO } from '@/lib/utils'
import { getShownStatus } from './treatment-status'

/**
 * Values of the treatment form and what is sent to the server. The form works in pesos,
 * everything that leaves it is integer cents. Error messages are translation keys.
 */

const DEFAULT_MINUTES = 30
const DEFAULT_MARKUP_PCT = 60
const MAX_MINUTES = 24 * 60
/** Same ceiling the service catalog has */
const MAX_PRICE_CENTS = 2_147_483_647

/** An appointment is still ahead, a treatment is of today or before */
export function isFutureDate(date: string | null | undefined): boolean {
  return Boolean(date) && String(date) > getLocalDateISO()
}

/** Not when an amount was typed behind the one that was there: 300 after 850.75 reads 850.75300 */
export function hasWholeCents(pesos: number): boolean {
  const cents = pesos * 100
  return Math.abs(cents - Math.round(cents)) < 1e-6
}

const minutesSchema = z
  .number({
    required_error: 'treatments.errors.minutesInvalid',
    invalid_type_error: 'treatments.errors.minutesInvalid',
  })
  .int('treatments.errors.minutesInvalid')
  .min(1, 'treatments.errors.minutesInvalid')
  .max(MAX_MINUTES, 'treatments.errors.minutesInvalid')

const priceSchema = z
  .number({
    required_error: 'treatments.errors.priceRequired',
    invalid_type_error: 'treatments.errors.priceRequired',
  })
  .min(0, 'treatments.errors.priceInvalid')
  .max(centsToPesos(MAX_PRICE_CENTS), 'treatments.errors.priceInvalid')
  .refine(hasWholeCents, 'treatments.errors.tooManyDecimals')

const quantitySchema = z
  .number({ invalid_type_error: 'treatments.errors.quantityInvalid' })
  .int('treatments.errors.quantityInvalid')
  .min(1, 'treatments.errors.quantityInvalid')
  .max(100, 'treatments.errors.quantityInvalid')

export const treatmentFormSchema = z
  .object({
    patient_id: z.string().min(1, 'treatments.errors.patientRequired'),
    service_id: z.string().min(1, 'treatments.errors.serviceRequired'),
    treatment_date: z
      .string()
      .min(1, 'treatments.errors.dateRequired')
      .refine((date) => date === '' || isCalendarDate(date), 'prescriptions.errors.date_invalid'),
    treatment_time: z.string().optional(), // HH:MM format for appointment time
    quantity: quantitySchema.optional(),
    minutes: minutesSchema,
    margin_pct: z.number().optional(), // Follows the price, so an empty box does not stop anyone
    sale_price: priceSchema,
    status: z.enum(['pending', 'completed', 'cancelled']),
    notes: z.string().optional(),
    // undefined: nothing is owed. null: marked as owed, amount still to be typed
    pending_balance: z.number().nullable().optional(),
    // What was already paid of one that is owed. Nobody types it. It is forgotten when they type the balance
    paid: z.number().optional(),
  })
  .superRefine((data, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })

    if (data.status === 'completed' && data.sale_price <= 0) {
      fail('status', 'treatments.errors.completedRequiresPrice')
    }
    if (isFutureDate(data.treatment_date) && !data.treatment_time && data.status !== 'cancelled') {
      fail('treatment_time', 'settings.calendar.timeRequired')
    }
    if (data.paid !== undefined && data.sale_price < data.paid) {
      fail('sale_price', 'treatments.errors.priceBelowPaid')
    } else if (data.pending_balance !== undefined) {
      if (data.pending_balance === null || data.pending_balance <= 0) {
        fail('pending_balance', 'treatments.errors.balanceRequired')
      } else if (!hasWholeCents(data.pending_balance)) {
        fail('pending_balance', 'treatments.errors.tooManyDecimals')
      } else if (pesosToCents(data.pending_balance) > pesosToCents(data.sale_price)) {
        fail('pending_balance', 'treatments.errors.balanceExceedsPrice')
      }
    }
  })

type TreatmentFormInput = z.infer<typeof treatmentFormSchema>
/** While it is being filled in, a number can be missing */
export type TreatmentFormData = Omit<TreatmentFormInput, 'sale_price' | 'minutes'> & {
  sale_price?: number
  minutes?: number
}

/** What each rule looks at, when it is more than the field that shows the error */
const RULE_FIELDS: Record<string, Array<keyof TreatmentFormData>> = {
  status: ['status', 'sale_price'],
  treatment_time: ['treatment_time', 'treatment_date', 'status'],
  pending_balance: ['pending_balance', 'sale_price'],
}

/**
 * The errors in what the person changed. An old treatment may break a rule of today, like an
 * appointment without an hour, and that is no reason to refuse a note or to keep it from being cancelled.
 */
export function errorsOfChanges<T extends object>(errors: T, values: TreatmentFormData, maybeSaved: TreatmentFormData[]): T {
  return Object.fromEntries(Object.entries(errors).filter(([field]) => {
    const looksAt = RULE_FIELDS[field] ?? [field as keyof TreatmentFormData]
    return looksAt.some((name) => maybeSaved.some((saved) => values[name] !== saved[name]))
  })) as T
}

export interface CostBasis {
  fixedPerMinuteCents: number
  variableCostCents: number
}

interface ServiceCosts {
  est_minutes?: number | null
  fixed_cost_cents?: number | null
  variable_cost_cents?: number | null
  price_cents?: number | null
}

interface StoredTreatment {
  patient_id: string
  service_id: string
  treatment_date: string
  treatment_time?: string | null
  minutes: number
  fixed_per_minute_cents?: number | null
  variable_cost_cents?: number | null
  margin_pct?: number | null
  price_cents: number
  amount_paid_cents?: number | null
  pending_balance_cents?: number | null
  status: TreatmentFormData['status']
  notes?: string | null
}

/** Chair time plus materials, for the duration in the form */
export function getTreatmentCostCents(basis: CostBasis, minutes: number | null | undefined): number {
  const validMinutes = Number.isFinite(minutes) ? Math.max(0, Number(minutes)) : 0
  return calculateBaseCost(calculateFixedCost(validMinutes, basis.fixedPerMinuteCents), basis.variableCostCents)
}

/** The catalog gives the cost for its usual duration. A treatment can last more or less */
export function getServiceCostBasis(service: ServiceCosts | null | undefined): CostBasis {
  const minutes = Number(service?.est_minutes) || 0
  return {
    fixedPerMinuteCents: minutes > 0 ? (Number(service?.fixed_cost_cents) || 0) / minutes : 0,
    variableCostCents: Number(service?.variable_cost_cents) || 0,
  }
}

/** The cost saved with the treatment, which is the one of the day it was made */
export function getStoredCostBasis(
  treatment: Pick<StoredTreatment, 'fixed_per_minute_cents' | 'variable_cost_cents'>
): CostBasis {
  return {
    fixedPerMinuteCents: Number(treatment.fixed_per_minute_cents) || 0,
    variableCostCents: Number(treatment.variable_cost_cents) || 0,
  }
}

/** Price in whole pesos for a markup over the cost */
export function priceFromMargin(costCents: number, marginPct: number): number {
  return Math.round(centsToPesos(calcularPrecioFinal(costCents, Math.max(0, marginPct))))
}

/** Markup over the cost with one decimal. Negative when the price does not cover it, as in Services */
export function marginFromPrice(costCents: number, pricePesos: number): number {
  if (costCents <= 0) return 0
  return Math.round(calculateRequiredMargin(costCents, pesosToCents(pricePesos)) * 1000) / 10
}

export function emptyTreatmentForm(date: string): TreatmentFormData {
  return {
    patient_id: '',
    service_id: '',
    treatment_date: date,
    treatment_time: '',
    quantity: 1,
    minutes: DEFAULT_MINUTES,
    margin_pct: DEFAULT_MARKUP_PCT,
    sale_price: undefined,
    status: 'pending',
    notes: '',
    pending_balance: undefined,
  }
}

/** What choosing a service fills in: the form shows the price that will be charged. What was already written stays */
export function getServiceDefaults(service: ServiceCosts, written: { minutes?: number; sale_price?: number } = {}) {
  const minutes = written.minutes ?? (Number(service.est_minutes) || DEFAULT_MINUTES)
  const costCents = getTreatmentCostCents(getServiceCostBasis(service), minutes)
  if (written.sale_price !== undefined) {
    return { minutes, sale_price: written.sale_price, margin_pct: marginFromPrice(costCents, written.sale_price) }
  }
  // Zero is a price too: a first visit that is free
  if (service.price_cents === null || service.price_cents === undefined) {
    return {
      minutes,
      sale_price: priceFromMargin(costCents, DEFAULT_MARKUP_PCT),
      margin_pct: DEFAULT_MARKUP_PCT,
    }
  }

  const salePrice = centsToPesos(Math.round(Number(service.price_cents)))
  return { minutes, sale_price: salePrice, margin_pct: marginFromPrice(costCents, salePrice) }
}

/** The money of a saved treatment */
export function moneyToFormValues(priceCents: number, balanceCents: number) {
  return {
    sale_price: centsToPesos(priceCents),
    pending_balance: balanceCents > 0 ? centsToPesos(balanceCents) : undefined,
    paid: balanceCents > 0 ? centsToPesos(Math.max(0, priceCents - balanceCents)) : undefined,
  }
}

export function treatmentToFormValues(treatment: StoredTreatment): TreatmentFormData {
  const money = moneyToFormValues(treatment.price_cents || 0, getTreatmentOutstandingBalanceCents(treatment))
  const costCents = getTreatmentCostCents(getStoredCostBasis(treatment), treatment.minutes)

  return {
    patient_id: treatment.patient_id || '',
    service_id: treatment.service_id || '',
    treatment_date: treatment.treatment_date || '',
    treatment_time: (treatment.treatment_time || '').slice(0, 5),
    minutes: treatment.minutes || DEFAULT_MINUTES,
    margin_pct: costCents > 0 ? marginFromPrice(costCents, money.sale_price) : treatment.margin_pct ?? 0,
    status: treatment.status ? getShownStatus(treatment.status) : 'pending',
    notes: treatment.notes || '',
    ...money,
  }
}

/**
 * What is owed with another price. What was already paid stays the same, so the balance is what moves.
 * A price under what was paid can not be saved, so until it is corrected the balance waits as it was.
 */
export function balanceWithPrice(
  { paid, pending_balance }: Pick<TreatmentFormData, 'paid' | 'pending_balance'>,
  price: number
): TreatmentFormData['pending_balance'] {
  if (paid === undefined || price < paid) return pending_balance
  const balanceCents = pesosToCents(price) - pesosToCents(paid)
  return balanceCents > 0 ? centsToPesos(balanceCents) : undefined
}

/**
 * What the copies add up to, in cents. Each one is saved with the whole price and the whole balance, so
 * it is what the patient ends up paying or owing. Nothing when there is only one.
 */
export function sumOfCopies(quantity: number | undefined, pesos: number | null | undefined): number | undefined {
  if (quantity === undefined || quantity < 2 || !quantitySchema.safeParse(quantity).success) return undefined
  const cents = pesosToCents(pesos ?? 0)
  return cents > 0 && Number.isFinite(cents) ? quantity * cents : undefined
}

/** The server reads the costs by itself, so the form only sends what the person decided */
export function toCreatePayload(values: TreatmentFormData) {
  const priceCents = pesosToCents(values.sale_price ?? 0)
  const balanceCents = pesosToCents(values.pending_balance ?? 0)

  return {
    patient_id: values.patient_id,
    service_id: values.service_id,
    treatment_date: values.treatment_date,
    treatment_time: values.treatment_time || undefined,
    quantity: values.quantity ?? 1,
    minutes: values.minutes ?? DEFAULT_MINUTES,
    margin_pct: Math.max(0, values.margin_pct ?? 0),
    status: values.status,
    notes: values.notes ?? '',
    price_cents: priceCents,
    pending_balance_cents: balanceCents,
    amount_paid_cents: Math.max(0, priceCents - balanceCents),
  }
}

/** `request_id` names the form that is open: sent twice, it is saved once */
export type NewTreatment = ReturnType<typeof toCreatePayload> & { request_id?: string }

export interface TreatmentChanges {
  patient_id?: string
  treatment_date?: string
  treatment_time?: string
  minutes?: number
  margin_pct?: number
  price_cents?: number
  pending_balance_cents?: number
  /** The money that may be saved, as far as the form knows, so a payment registered meanwhile is not lost */
  expected_money?: { price_cents: number; balance_cents: number }[]
  status?: TreatmentFormData['status']
  notes?: string
  /** What the notes may say in the server */
  seen?: Partial<TreatmentFormData>[]
}

/**
 * Only what is different from what may be saved. Sending everything would write back the
 * old balance over a payment registered meanwhile in another tab.
 */
export function toUpdatePayload(values: TreatmentFormData, maybeSaved: TreatmentFormData[]): TreatmentChanges {
  const isDifferent = (field: keyof TreatmentFormData) =>
    maybeSaved.some((saved) => (values[field] ?? '') !== (saved[field] ?? ''))
  const changes: TreatmentChanges = {}

  if (isDifferent('patient_id')) changes.patient_id = values.patient_id
  if (isDifferent('treatment_date')) changes.treatment_date = values.treatment_date
  if (isDifferent('treatment_time')) changes.treatment_time = values.treatment_time ?? ''
  if (isDifferent('minutes')) changes.minutes = values.minutes
  if (isDifferent('margin_pct')) changes.margin_pct = Math.max(0, values.margin_pct ?? 0)
  const owed = maybeSaved.map((saved) => saved.pending_balance ?? 0)
  if (isDifferent('sale_price')) changes.price_cents = pesosToCents(values.sale_price ?? 0)
  // With another price, the same balance means that something was paid. What is on screen is what is saved
  const movesDebt = changes.price_cents !== undefined && owed.some((balance) => balance > 0)
  if (movesDebt || owed.some((balance) => balance !== (values.pending_balance ?? 0))) {
    changes.pending_balance_cents = pesosToCents(values.pending_balance ?? 0)
  }
  if (changes.price_cents !== undefined || changes.pending_balance_cents !== undefined) {
    changes.expected_money = maybeSaved.map(({ sale_price, pending_balance }) => ({
      price_cents: pesosToCents(sale_price ?? 0),
      balance_cents: pesosToCents(pending_balance ?? 0),
    }))
  }
  if (isDifferent('status')) changes.status = values.status
  if (isDifferent('notes')) changes.notes = values.notes ?? ''

  return withSeen(changes, maybeSaved, ['notes'], ['patient_id'])
}
