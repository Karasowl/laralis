/**
 * Work schedule of a clinic from its settings row. Older rows keep the days and the
 * productivity under a long name and a short one. Every screen has to read the same
 * one, or the cost per minute changes from one page to the next.
 */
import { hasUnchosenWeek } from '@/app/api/settings/time/time-settings-record'
import type { WorkingDaysConfig } from './dates'

export interface TimeSettingsRow {
  work_days?: number | null
  working_days_per_month?: number | null
  hours_per_day?: number | null
  real_pct?: number | null
  real_hours_percentage?: number | null
  working_days_config?: unknown
}

export interface WorkSchedule {
  workDaysPerMonth: number
  hoursPerDay: number
  /** Productive share of the time, 0 to 1. */
  productivity: number
  /** Weekdays that the clinic works, when the person chose them. */
  weekdays: WorkingDaysConfig | null
}

export function readWorkSchedule(row: TimeSettingsRow | null | undefined): WorkSchedule | null {
  if (!row) return null
  const productivity = Number(row.real_hours_percentage ?? row.real_pct ?? 0) || 0
  return {
    workDaysPerMonth: Math.max(0, Number(row.working_days_per_month ?? row.work_days) || 0),
    hoursPerDay: Math.max(0, Number(row.hours_per_day) || 0),
    // Stored as 0.8 or as 80
    productivity: Math.min(1, Math.max(0, productivity > 1 ? productivity / 100 : productivity)),
    weekdays: hasUnchosenWeek(row) ? null : (row.working_days_config as WorkingDaysConfig | null) || null,
  }
}
