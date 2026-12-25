import type { PeriodActivity } from './break-even'
import { untilToday, type PeriodRange } from './panel-period'
import type { PanelAccess } from './use-panel-access'
import { usePanelQuery } from './use-panel-query'

export interface RevenueAnswer { data: { total_cents: number } & PeriodActivity }
export interface ExpensesAnswer { expenses: { current: number } }
export interface PatientsAnswer { patients: { new: number; attended: number; visits: number } }
export interface TreatmentsAnswer { treatments: { total: number; completed: number; pending: number } }

export type PeriodNumbers = ReturnType<typeof usePeriodNumbers>

const numberAddress = (name: string, clinicId: string, range: PeriodRange) =>
  `/api/dashboard/${name}?clinicId=${clinicId}&period=custom&date_from=${range.from}&date_to=${range.to}`

/** One address for every screen with the income, so it cannot differ between them. */
export const revenueAddress = (clinicId: string, { from, to }: PeriodRange) =>
  `/api/reports/revenue?clinicId=${clinicId}&from=${from}&to=${to}`

/** The main numbers of a period, each with its own state. Without a range it asks for nothing. */
export function usePeriodNumbers(clinicId: string, range: PeriodRange | undefined, access: PanelAccess) {
  const address = (name: string, allowed = true, days = range) =>
    (days && allowed ? numberAddress(name, clinicId, days) : null)
  const options = { autoRefresh: true }

  return {
    revenue: usePanelQuery<RevenueAnswer>(range ? revenueAddress(clinicId, range) : null, options),
    expenses: usePanelQuery<ExpensesAnswer>(address('expenses'), options),
    patients: usePanelQuery<PatientsAnswer>(address('patients', access.patients, range && untilToday(range)), options),
    treatments: usePanelQuery<TreatmentsAnswer>(address('treatments', access.treatments), options),
  }
}
