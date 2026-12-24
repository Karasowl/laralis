import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'

export type TreatmentRow = Record<string, any>

/** The treatment as the screens know it, without what Convex adds for itself */
export function withoutConvexFields(treatment: TreatmentRow): TreatmentRow {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...row } = treatment
  return row
}

/** Read from the balance, because some old ones do not say how much was paid */
export const getPaidCents = (treatment: TreatmentRow): number =>
  Math.max(0, Number(treatment.price_cents ?? 0) - getTreatmentOutstandingBalanceCents(treatment))
