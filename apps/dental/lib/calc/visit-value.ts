/**
 * What each visit leaves, in cents: the price of what was done divided by the visits.
 *
 * Two treatments on the same day are one visit, so it is not the average price of a treatment.
 * Null when nobody came or nothing was charged: there is no visit to measure.
 */
export function visitValueCents(billedCents: number | undefined, visits: number | undefined): number | null {
  if (!billedCents || !visits || billedCents <= 0 || visits <= 0) return null
  return Math.round(billedCents / visits)
}
