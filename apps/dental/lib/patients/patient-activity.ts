import { getOwedCents } from '@/lib/calc/treatment-payment'

export interface PatientActivity {
  treatments: number
  /** Different days with a treatment */
  visits: number
  /** Completed and not given back */
  spent_cents: number
  /** Owed for what is already done */
  balance_cents: number
  /** What is left to pay of their appointments */
  booked_cents: number
}

type TreatmentRow = Record<string, any>

/** What each patient has done and owes. Cancelled treatments do not count */
export function summarizePatientActivity(treatments: TreatmentRow[]): Map<string, PatientActivity> {
  const activity = new Map<string, PatientActivity>()
  const days = new Map<string, Set<string>>()

  for (const treatment of treatments) {
    const id = treatment.patient_id
    if (!id || treatment.status === 'cancelled') continue

    const entry = activity.get(id) ?? { treatments: 0, visits: 0, spent_cents: 0, balance_cents: 0, booked_cents: 0 }
    const visited = days.get(id) ?? new Set<string>()
    visited.add(String(treatment.treatment_date ?? '').slice(0, 10))
    days.set(id, visited)

    entry.treatments += 1
    entry.visits = visited.size
    if (treatment.status === 'completed' && !treatment.is_refunded) {
      entry.spent_cents += Math.round(Number(treatment.price_cents) || 0)
    }
    const { doneCents, bookedCents } = getOwedCents(treatment)
    entry.balance_cents += doneCents
    entry.booked_cents += bookedCents
    activity.set(id, entry)
  }

  return activity
}
