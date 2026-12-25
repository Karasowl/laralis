import { z } from 'zod'
import {
  calcularPrecioFinal,
  calculateBaseCost,
  calculateFixedCost,
  calculateRequiredMargin,
  PROPOSED_MARKUP_PCT,
  proposedPriceCents,
} from '@/lib/calc/tarifa'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { centsToPesos, pesosToCents } from '@/lib/money'
import { withSeen } from '@/lib/patients/changed-meanwhile'
import { getLocalDateISO } from '@/lib/utils'
import { hasWholeCents, moneyToFormValues, owedCents, toStoredMoney } from './form-money'
import { getShownStatus } from './treatment-status'

/**
 * Values of the treatment form and what is sent to the server. The form works in pesos,
 * everything that leaves it is integer cents. Error messages are translation keys.
 */

const DEFAULT_MINUTES = 30
const MAX_MINUTES = 24 * 60
/** Same ceiling the service catalog has */
const MAX_PRICE_CENTS = 2_147_483_647

/** An appointment is still ahead, a treatment is of today or before */
export function isFutureDate(date: string | null | undefined): boolean {
  return Boolean(date) && String(date) > getLocalDateISO()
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
    // What was already paid. It is typed as the deposit of one that is ahead, and forgotten when they type the balance
    paid: z.number().optional(),
    // What cancelling it left in favor of the patient. Nobody types it: it comes back when it is opened again
    credit_left: z.number().optional(),
  })
  .superRefine((data, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })

    if (isFutureDate(data.treatment_date) && !data.treatment_time && data.status !== 'cancelled') {
      fail('treatment_time', 'settings.calendar.timeRequired')
    }
    if (data.status === 'pending') {
      const { paid = 0 } = data
      if (paid < 0) fail('paid', 'treatments.errors.depositInvalid')
      else if (!hasWholeCents(paid)) fail('paid', 'treatments.errors.tooManyDecimals')
      else if (pesosToCents(paid) > pesosToCents(data.sale_price)) fail('paid', 'treatments.errors.depositExceedsPrice')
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
  credit_left_cents?: number | null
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
    // Until a service is chosen there is no cost to earn anything over
    margin_pct: undefined,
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
  // Zero is a price too: a first visit that is free. Without one, the same that Services proposes
  if (service.price_cents === null || service.price_cents === undefined) {
    return {
      minutes,
      sale_price: centsToPesos(proposedPriceCents(costCents)),
      margin_pct: PROPOSED_MARKUP_PCT,
    }
  }

  const salePrice = centsToPesos(Math.round(Number(service.price_cents)))
  return { minutes, sale_price: salePrice, margin_pct: marginFromPrice(costCents, salePrice) }
}

export function treatmentToFormValues(treatment: StoredTreatment): TreatmentFormData {
  const status = treatment.status ? getShownStatus(treatment.status) : 'pending'
  const money = moneyToFormValues(treatment.price_cents || 0, getTreatmentOutstandingBalanceCents(treatment), status)
  const costCents = getTreatmentCostCents(getStoredCostBasis(treatment), treatment.minutes)

  return {
    patient_id: treatment.patient_id || '',
    service_id: treatment.service_id || '',
    treatment_date: treatment.treatment_date || '',
    treatment_time: (treatment.treatment_time || '').slice(0, 5),
    minutes: treatment.minutes || DEFAULT_MINUTES,
    margin_pct: costCents > 0 ? marginFromPrice(costCents, money.sale_price) : treatment.margin_pct ?? 0,
    status,
    notes: treatment.notes || '',
    // Only one that is cancelled gets it back. An open one may still say it, from the version before
    credit_left: status === 'cancelled' && treatment.credit_left_cents ? centsToPesos(treatment.credit_left_cents) : undefined,
    ...money,
  }
}

/** The server reads the costs by itself, so the form only sends what the person decided */
export function toCreatePayload(values: TreatmentFormData, canCharge = true) {
  const priceCents = pesosToCents(values.sale_price ?? 0)
  // Whoever may not charge leaves it owed, whatever its state
  const balanceCents = canCharge ? owedCents(values) : priceCents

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

/** The money of a treatment as a screen shows it. What cancelling it left in favor of the patient tells it apart from one nobody has paid */
export interface MoneyOnScreen {
  price_cents: number
  balance_cents: number
  status: TreatmentFormData['status']
  credit_left_cents: number
}

/** `request_id` names the form that is open: sent twice, it is saved once */
export type NewTreatment = ReturnType<typeof toCreatePayload> & Pick<TreatmentChanges, 'request_id' | 'is_courtesy'>

export interface TreatmentChanges {
  patient_id?: string
  treatment_date?: string
  treatment_time?: string
  minutes?: number
  margin_pct?: number
  price_cents?: number
  pending_balance_cents?: number
  /** The money that may be saved, as far as the form knows, so a payment registered meanwhile is not lost */
  expected_money?: MoneyOnScreen[]
  status?: TreatmentFormData['status']
  notes?: string
  /** What the notes may say in the server */
  seen?: Partial<TreatmentFormData>[]
  /** What happened with money that was already paid, and why when it was given back */
  money_answer?: 'returned' | 'credit'
  refund_reason?: string
  /** The part of what is charged that is paid with what the patient has in favor */
  credit_cents?: number
  /** They said that nobody pays for it, and that the price is not missing */
  is_courtesy?: boolean
  /** Opens it again without what it left in favor of the patient, because it was already used */
  without_credit?: boolean
  /** The same each time it is sent, so the credit does not move twice */
  request_id?: string
}

/** The money that may be saved, so nothing is written over a payment registered meanwhile */
export const toExpectedMoney = (maybeSaved: TreatmentFormData[]): MoneyOnScreen[] => maybeSaved.map((saved) => {
  const { price_cents, pending_balance_cents } = toStoredMoney(saved)
  return {
    price_cents,
    balance_cents: pending_balance_cents,
    status: saved.status,
    credit_left_cents: saved.status === 'cancelled' ? pesosToCents(saved.credit_left ?? 0) : 0,
  }
})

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
  const owed = maybeSaved.map(owedCents)
  if (isDifferent('sale_price')) changes.price_cents = pesosToCents(values.sale_price ?? 0)
  // The form does not ask for the money of one that is cancelled, nor of one that gets it back from the credit
  const asksMoney = values.status !== 'cancelled' && !values.credit_left
  // With another price, the same balance means that something was paid. What is on screen is what is saved
  if (asksMoney && (changes.price_cents !== undefined || owed.some((balance) => balance !== owedCents(values)))) {
    changes.pending_balance_cents = owedCents(values)
  }
  if (changes.price_cents !== undefined || changes.pending_balance_cents !== undefined) {
    changes.expected_money = toExpectedMoney(maybeSaved)
  }
  if (isDifferent('status')) changes.status = values.status
  if (isDifferent('notes')) changes.notes = values.notes ?? ''

  return withSeen(changes, maybeSaved, ['notes'], ['patient_id'])
}
