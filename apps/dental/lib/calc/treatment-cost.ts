/**
 * Cost snapshot of a treatment. Rows imported from the old database only have
 * `duration_minutes` and `fixed_cost_per_minute_cents`. Newer ones also carry the
 * short names. Reading a single name leaves the time cost at zero for the others.
 */
export interface CostedTreatment {
  duration_minutes?: number | null
  minutes?: number | null
  fixed_cost_per_minute_cents?: number | null
  fixed_per_minute_cents?: number | null
  variable_cost_cents?: number | null
}

const positive = (value: unknown) => Math.max(0, Number(value) || 0)

export function treatmentMinutes(treatment: CostedTreatment): number {
  return positive(treatment.duration_minutes ?? treatment.minutes)
}

export function treatmentFixedPerMinuteCents(treatment: CostedTreatment): number {
  return positive(treatment.fixed_cost_per_minute_cents ?? treatment.fixed_per_minute_cents)
}

/** Share of the clinic fixed costs used by the time of the treatment. */
export function treatmentFixedCostCents(treatment: CostedTreatment): number {
  return Math.round(treatmentFixedPerMinuteCents(treatment) * treatmentMinutes(treatment))
}

/** Materials plus time. It is spent even when the treatment is refunded later. */
export function treatmentCostCents(treatment: CostedTreatment): number {
  return positive(treatment.variable_cost_cents) + treatmentFixedCostCents(treatment)
}
