import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isCancelledStatus, planMoneyChange, type CreditMovement } from '@/lib/calc/treatment-money'
import { deriveTreatmentPaymentState, getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { getClinicToday, isCalendarDate, timeToMinutes } from '@/lib/calendar/clinic-time'
import { holdsSlot } from '@/lib/calendar/conflict-detection'
import { findBlockingAppointments } from '@/lib/calendar/server-conflicts'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { findChanged } from '@/lib/patients/changed-meanwhile'
import { followFirstVisit } from '@/lib/patients/first-visit'
import { isCreditStored, storeMoney, toCreditRows } from '@/lib/patients/patient-credit'
import { idFromRequest } from '@/lib/patients/request-id'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { applyRowOperations } from '@/lib/snapshots/row-batch'
import { centsSchema } from '../cents'
import { appointmentConflict, treatmentError } from '../errors'
import { moneyOfNow, readMoney, toMoneyFields, toRefundFields, withLatest } from '../treatment-money'
import { withoutConvexFields, type TreatmentRow } from '../treatment-row'

export const treatmentUpdateSchema = z.object({
  clinic_id: z.string().uuid().optional(),
  patient_id: z.string().uuid().optional(),
  service_id: z.string().uuid().optional(),
  treatment_date: z.string().refine(isCalendarDate, 'Invalid date').optional(),
  treatment_time: z.string().refine((value) => !value || timeToMinutes(value) !== null, 'Invalid time').optional(),
  minutes: z.coerce.number().int().positive().optional(),
  fixed_per_minute_cents: z.coerce.number().int().nonnegative().optional(),
  variable_cost_cents: z.coerce.number().int().nonnegative().optional(),
  margin_pct: z.coerce.number().nonnegative().optional(),
  price_cents: centsSchema.optional(),
  amount_paid_cents: centsSchema.optional(),
  pending_balance_cents: centsSchema.optional(),
  status: z.enum(['pending', 'scheduled', 'in_progress', 'completed', 'cancelled', 'no_show']).optional(),
  notes: z.string().optional(),
  /** What may be saved, as far as the form knows. More than one when the answer to a change got lost */
  expected_money: z.array(z.object({ price_cents: z.number(), balance_cents: z.number() })).optional(),
  seen: z.array(z.object({ patient_id: z.string(), notes: z.string().nullable() }).partial()).optional(),
  /** What happened with the money already paid, when it is cancelled: given back, or in favor of the patient */
  money_answer: z.enum(['returned', 'credit']).optional(),
  refund_reason: z.string().trim().min(1).optional(),
  /** Opens again a cancelled one whose credit was already used in something else */
  without_credit: z.boolean().optional(),
  /** The same each time it is sent, so the credit does not move twice when an answer gets lost */
  request_id: z.string().optional(),
  snapshot_costs: z.unknown().optional(),
  _allow_service_change: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'No fields to update',
}).refine((data) => data.money_answer !== 'returned' || data.refund_reason !== undefined, {
  message: 'refund_reason is required when the money was returned',
})

export type TreatmentUpdate = z.infer<typeof treatmentUpdateSchema>

interface UpdateRequest {
  id: string
  clinicId: string
  userId: string
  body: TreatmentUpdate
  /** The same change, with the names its fields are stored with */
  changes: TreatmentRow
}

const REFUNDED_KEEPS = ['status', 'price_cents', 'pending_balance_cents', 'amount_paid_cents']

export const updateTreatment = (request: UpdateRequest): Promise<NextResponse> => withLatest(() => tryUpdate(request))

const updated = (treatment: TreatmentRow) => NextResponse.json({
  data: withoutConvexFields(treatment),
  message: 'Treatment updated successfully',
})

/** Null when nothing was saved because somebody else changed the treatment meanwhile */
async function tryUpdate({ id, clinicId, userId, body, changes }: UpdateRequest): Promise<NextResponse | null> {
  const payload = { ...changes }
  const current = await getConvexDocumentByLegacyId('treatments', id) as TreatmentRow | null
  if (!current || current.clinic_id !== clinicId) {
    return NextResponse.json({ error: 'Treatment not found' }, { status: 404 })
  }

  const { request_id, status, price_cents, pending_balance_cents, money_answer } = body
  const whatIsAsked = JSON.stringify([status, price_cents, pending_balance_cents, money_answer])
  const creditId = (index: number) => idFromRequest(clinicId, request_id, id, whatIsAsked, index)
  if (request_id && await isCreditStored(clinicId, creditId(0))) return updated(current)

  const changed = findChanged(current, body.seen, payload)
  if (changed) {
    return treatmentError(409, 'changed_meanwhile', 'It was changed after the form was opened.', { changed })
  }

  const priceBefore = Number(current.price_cents ?? 0)
  const balanceBefore = getTreatmentOutstandingBalanceCents(current)
  // Price and balance go together: somebody may have charged just what the price went down
  const isOnScreen = body.expected_money?.some((known) =>
    known.price_cents === Math.round(priceBefore) && known.balance_cents === balanceBefore) ?? true
  if (!isOnScreen) {
    return treatmentError(409, 'balance_changed', 'The balance is not the one on screen anymore.', moneyOfNow(current))
  }

  if (current.is_refunded && REFUNDED_KEEPS.some((field) => payload[field] !== undefined && payload[field] !== current[field])) {
    return treatmentError(409, 'ALREADY_REFUNDED', 'A refunded treatment keeps its status and its money.')
  }

  const opensOrCancels = payload.status !== undefined && isCancelledStatus(payload.status) !== isCancelledStatus(current.status)
  const changesMoney = [payload.price_cents, payload.pending_balance_cents, payload.amount_paid_cents]
    .some((cents) => cents !== undefined)
  const cannotCharge = opensOrCancels || changesMoney
    ? await forbiddenIfMissingPermission(userId, clinicId, 'treatments.mark_paid')
    : null
  if (payload.amount_paid_cents !== undefined) {
    payload.pending_balance_cents ??= Math.max(0, (payload.price_cents ?? priceBefore) - payload.amount_paid_cents)
  }
  let credits: CreditMovement[] = []

  if (opensOrCancels) {
    const before = readMoney(current)
    const plan = planMoneyChange(before, {
      status: payload.status,
      priceCents: payload.price_cents,
      balanceCents: payload.pending_balance_cents,
      answer: money_answer,
      // Whoever may not charge leaves it owed. The credit stays with the patient, to be used when it is charged
      withoutCredit: body.without_credit === true || cannotCharge !== null,
    })
    const movesMoney = 'unansweredCents' in plan || plan.isRefund || plan.credits.length > 0
      || plan.money.paidCents !== before.paidCents
    if (movesMoney && cannotCharge) {
      return treatmentError(403, 'charge_permission_required', 'It moves money that was already paid, which takes the permission treatments.mark_paid.')
    }
    if ('unansweredCents' in plan) {
      return treatmentError(
        409,
        'money_answer_required',
        'The patient already paid. Send money_answer "returned" with a refund_reason, or "credit" to leave it in favor of the patient.',
        { paid_cents: plan.unansweredCents, ...moneyOfNow(current) }
      )
    }
    if (plan.isRefund) {
      for (const field of REFUNDED_KEEPS) delete payload[field]
      Object.assign(payload, toRefundFields(String(body.refund_reason), payload.updated_at))
    } else {
      Object.assign(payload, toMoneyFields(plan.money, current))
      credits = plan.credits
    }
  } else if (changesMoney) {
    const priceCents: number = payload.price_cents ?? priceBefore
    // Read from the balance, because some old ones do not say how much was paid
    const paidOfPrice = Math.max(0, priceBefore - balanceBefore)
    // Whoever may not charge takes part of what was paid with a price typed wrong. It is back when they correct it
    const paidBefore = balanceBefore > 0 ? paidOfPrice : Math.max(paidOfPrice, current.paid_before_lower_price_cents ?? 0)
    let paidBeforeLowerPrice: number | null = null

    if (payload.pending_balance_cents === undefined) {
      if (balanceBefore > 0 && priceCents < paidBefore) {
        return treatmentError(400, 'price_below_paid', 'The patient already paid more than that price.')
      }
      // A new price does not change what was paid, so what is owed moves with it. One that was paid in
      // full stays that way, unless whoever raises the price may not say that the difference was paid
      const isStillPaid = balanceBefore === 0 && (!cannotCharge || priceCents <= paidBefore)
      payload.pending_balance_cents = isStillPaid ? 0 : priceCents - paidBefore
      if (cannotCharge && priceCents < paidBefore) paidBeforeLowerPrice = paidBefore
    }
    if (paidBeforeLowerPrice !== (current.paid_before_lower_price_cents ?? null)) {
      payload.paid_before_lower_price_cents = paidBeforeLowerPrice
    }
    // The screens edit the price and the balance, and what was paid follows from both
    payload.amount_paid_cents ??= Math.max(0, priceCents - payload.pending_balance_cents)

    const paidNow = Math.max(payload.amount_paid_cents, priceCents - payload.pending_balance_cents)
    if (cannotCharge && paidNow > paidBefore) return cannotCharge
  }

  const problem = await findUpdateProblem(clinicId, current, payload)
  if (problem) return problem

  // Whether it is paid also depends on the state
  if (payload.status !== undefined || payload.pending_balance_cents !== undefined) {
    const { pendingBalanceCents, isPaid } = deriveTreatmentPaymentState({
      pendingBalanceCents: payload.pending_balance_cents ?? balanceBefore,
      status: payload.status ?? current.status,
    })
    if (payload.pending_balance_cents !== undefined || current.pending_balance_cents == null) {
      payload.pending_balance_cents = pendingBalanceCents
    }
    if (isPaid !== current.is_paid) payload.is_paid = isPaid
  }

  const creditRows = toCreditRows(credits, {
    idOf: creditId,
    clinic_id: clinicId,
    patient_id: payload.patient_id ?? current.patient_id,
    treatment_id: id,
    created_by: userId,
    note: body.refund_reason,
  })
  const stored = await storeMoney({ clinicId, treatment: { read: current, changes: payload }, credits: creditRows })
  if (stored.result === 'changed') return null
  if (stored.result === 'repeated') return updated(await getConvexDocumentByLegacyId('treatments', id) as TreatmentRow)
  if (stored.result === 'not_enough') {
    return treatmentError(409, 'credit_used', 'What it left in favor of the patient was already used. Send without_credit to open it again owing everything.', {
      left_cents: Number(current.credit_left_cents ?? 0),
      credit_cents: stored.creditCents,
      ...moneyOfNow(current),
    })
  }
  const next = { ...current, ...payload }

  // Somebody else may have saved the same hour between the check above and this one
  const takenMeanwhile = await findTimeProblem(clinicId, current, next)
  if (takenMeanwhile) {
    const before = Object.fromEntries(Object.keys(payload).map((field) => [field, current[field] ?? null]))
    await applyRowOperations([
      { op: 'patch', table: 'treatments', id, changes: before },
      ...creditRows.map((row) => ({ op: 'delete' as const, table: 'patient_credits', id: row.id })),
    ])
    return takenMeanwhile
  }

  const isOver = payload.status === 'completed' || isCancelledStatus(payload.status)
  if (isOver && String(current.status) === 'scheduled') await cancelReminders(clinicId, id)
  try {
    await followFirstVisit(clinicId, current, next)
  } catch (error) {
    console.warn('[treatments PUT] Failed to adjust Convex patient first_visit_date:', error)
  }
  return updated(next)
}

/** True when saving `next` takes time on the calendar that `current` did not have yet */
function takesNewTime(current: TreatmentRow, next: TreatmentRow) {
  const today = getClinicToday()
  if (!holdsSlot(next, today)) return false
  return (
    !holdsSlot(current, today) ||
    next.treatment_date !== current.treatment_date ||
    timeToMinutes(next.treatment_time) !== timeToMinutes(current.treatment_time) ||
    Number(next.duration_minutes) > Number(current.duration_minutes)
  )
}

/** Why the change can not be saved, or null when it can */
async function findUpdateProblem(clinicId: string, current: TreatmentRow, changes: TreatmentRow) {
  const next = { ...current, ...changes }

  if (changes.patient_id !== undefined && changes.patient_id !== current.patient_id) {
    const patient = await getConvexDocumentByLegacyId('patients', changes.patient_id) as TreatmentRow | null
    if (patient?.clinic_id !== clinicId) {
      return treatmentError(404, 'patient_not_found', 'Patient not found in this clinic.')
    }
    if (current.credit_used_cents || current.credit_left_cents) {
      return treatmentError(409, 'credit_keeps_patient', 'Its money comes from the credit of its patient, or went to it.')
    }
  }
  if (changes.service_id !== undefined && changes.service_id !== current.service_id) {
    const service = await getConvexDocumentByLegacyId('services', changes.service_id) as TreatmentRow | null
    if (service?.clinic_id !== clinicId) {
      return treatmentError(404, 'service_not_found', 'Service not found in this clinic.')
    }
  }

  const changesMoney = changes.price_cents !== undefined || changes.pending_balance_cents !== undefined
  const accountedCents = Number(next.pending_balance_cents || 0) + (changes.amount_paid_cents ?? 0)
  if (changesMoney && accountedCents > Number(next.price_cents || 0)) {
    return treatmentError(400, 'balance_exceeds_price', 'What was paid and what is owed can not add up to more than the price.')
  }

  return findTimeProblem(clinicId, current, next)
}

/** The appointment that already has the new hour of this one, or null when it is free */
async function findTimeProblem(clinicId: string, current: TreatmentRow, next: TreatmentRow) {
  if (!takesNewTime(current, next)) return null
  const conflicts = await findBlockingAppointments({
    clinicId,
    date: next.treatment_date,
    time: next.treatment_time,
    durationMinutes: Number(next.duration_minutes || next.minutes || 30),
    excludeId: String(current.id ?? current.legacyId),
  })
  return conflicts.length > 0 ? appointmentConflict(conflicts) : null
}

/** Nobody has to be reminded of one that is done or cancelled */
async function cancelReminders(clinicId: string, treatmentId: string) {
  try {
    const reminders = await listConvexDocumentsByClinic('scheduled_reminders', clinicId) as TreatmentRow[]
    const now = new Date().toISOString()
    for (const reminder of reminders) {
      if (String(reminder.treatment_id) !== treatmentId || reminder.status !== 'pending') continue
      await patchConvexDocumentByLegacyId('scheduled_reminders', String(reminder.id ?? reminder.legacyId), {
        status: 'cancelled',
        processed_at: now,
        updated_at: now,
      })
    }
  } catch (error) {
    console.warn('[treatments PUT] Failed to cancel Convex reminders:', error)
  }
}
