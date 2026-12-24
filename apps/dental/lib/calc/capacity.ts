/** Time that a clinic can fill with treatments, for the panel and for Lara. */
import type { WorkSchedule } from './time-settings'

/**
 * A clinic that opens 8 hours with 75% of productive time has 6 to fill, the same share that the
 * cost per minute uses. Old settings without a percentage count the whole day, and there is
 * nothing to fill until the clinic saves its hours.
 */
export function productiveMinutesPerDay(schedule: WorkSchedule | null): number {
  return schedule ? schedule.hoursPerDay * 60 * (schedule.productivity || 1) : 0
}
