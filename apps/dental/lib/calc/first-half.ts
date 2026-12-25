import type { Period } from './period'

const DAY_MS = 86_400_000
const dayNumber = (date: string) => Date.parse(date) / DAY_MS

/**
 * How many times each service was done in the first of the two halves that `findDecliningServices`
 * compares: the days from the start of the period to the last one with a treatment, cut in two.
 */
export function countFirstHalfByService(
  treatments: Array<{ service_id: string; treatment_date: string }>,
  { from, to }: Period
): Map<string, number> {
  const done = treatments
    .map(({ service_id, treatment_date }) => ({ service_id, day: treatment_date.slice(0, 10) }))
    .filter(({ day }) => day >= from && day <= to)
  const last = done.reduce((latest, { day }) => (day > latest ? day : latest), from)
  // With an odd number of days the one in the middle belongs to neither half
  const daysPerHalf = Math.floor((dayNumber(last) - dayNumber(from) + 1) / 2)

  const counts = new Map<string, number>()
  for (const { service_id, day } of done) {
    if (dayNumber(day) - dayNumber(from) < daysPerHalf) counts.set(service_id, (counts.get(service_id) ?? 0) + 1)
  }
  return counts
}
