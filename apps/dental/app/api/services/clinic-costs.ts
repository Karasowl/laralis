import { normalizeTimeSettingsRecord } from '@/app/api/settings/time/time-settings-record'
import { calculateMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { calculateTimeCosts } from '@/lib/calc/tiempo'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'

export type ImportedRecord = Record<string, any>

const toNumber = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Fixed cost of one productive minute in cents. Zero while the schedule or the costs are missing. */
export function fixedCostPerMinuteCents(
  timeSettings: ImportedRecord | null | undefined,
  fixedCosts: ImportedRecord[],
  assets: ImportedRecord[]
): number {
  const settings = normalizeTimeSettingsRecord(timeSettings)
  if (!settings) return 0

  const depreciationCents = assets.reduce((sum, asset) => {
    const months = toNumber(asset.depreciation_months)
    return months > 0 ? sum + calculateMonthlyDepreciation(toNumber(asset.purchase_price_cents), months) : sum
  }, 0)
  const monthlyCents = fixedCosts.reduce((sum, cost) => sum + toNumber(cost.amount_cents), depreciationCents)

  const schedule = {
    workDaysPerMonth: toNumber(settings.work_days),
    hoursPerDay: toNumber(settings.hours_per_day),
    effectiveWorkPercentage: Math.min(1, toNumber(settings.real_pct) / 100),
  }
  // The formula refuses to share costs among no minutes at all
  const productiveMinutes = schedule.workDaysPerMonth * schedule.hoursPerDay * 60 * schedule.effectiveWorkPercentage
  return productiveMinutes >= 1 ? calculateTimeCosts(schedule, monthlyCents).fixedPerMinuteCents : 0
}

export async function readFixedCostPerMinuteCents(clinicId: string): Promise<number> {
  const [schedules, fixedCosts, assets] = (await Promise.all([
    listConvexDocumentsByClinic('settings_time', clinicId),
    listConvexDocumentsByClinic('fixed_costs', clinicId),
    listConvexDocumentsByClinic('assets', clinicId),
  ])) as ImportedRecord[][]
  // The latest one wins, as in the time screen
  const [schedule] = [...schedules].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
  return fixedCostPerMinuteCents(schedule, fixedCosts, assets)
}
