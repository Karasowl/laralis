/**
 * Values the screens calculate from several columns. They are added to the rows so Lara reads
 * the same number a person sees, instead of working it out again.
 */
import { missingFigures } from '@/app/api/assets/asset-record'
import { supplyRow } from '@/app/supplies/components/supply-row'
import { createLeadConversion } from '@/lib/calc/lead-conversion'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import type { Supply } from '@/lib/types'
import { treatmentCost, treatmentIncome, treatmentProfit } from '../snapshot/period-totals'
import { dayOf } from '../snapshot/rows'
import { assetDepreciation, serviceCosts, type ServiceCost } from '../snapshot/service-costs'
import type { DataRow } from './catalog'

export function withTreatmentMoney(row: DataRow): DataRow {
  const sold = row.status === 'completed' && !row.is_refunded
  return {
    ...row,
    income_cents: treatmentIncome(row),
    pending_balance_cents: sold ? getTreatmentOutstandingBalanceCents(row) : 0,
    cost_cents: treatmentCost(row),
    profit_cents: treatmentProfit(row),
  }
}

/** What a treatment cost and left. Only for people who may see the financial reports */
export const FINANCE_FIELDS = [
  'income_cents', 'cost_cents', 'profit_cents', 'variable_cost_cents', 'fixed_cost_per_minute_cents',
  'fixed_per_minute_cents', 'margin_pct',
]

export const withoutFinances = (row: DataRow): DataRow =>
  Object.fromEntries(Object.entries(row).filter(([field]) => !FINANCE_FIELDS.includes(field)))

/** The day of the first completed treatment is the day the panel counts a patient as new */
export function withVisits(patients: DataRow[], treatments: DataRow[], today: string): DataRow[] {
  const first = firstTreatmentDateByPatient(treatments, today)
  const last = new Map<string, string>()
  for (const treatment of treatments) {
    const day = dayOf(treatment.treatment_date)
    const patient = String(treatment.patient_id)
    if (treatment.status === 'completed' && day > (last.get(patient) ?? '')) last.set(patient, day)
  }
  return patients.map((row) => ({
    ...row,
    first_completed_date: first.get(String(row.id)) ?? null,
    last_completed_date: last.get(String(row.id)) ?? null,
  }))
}

/** The panel counts a lead as converted from the day they came, not from the day they were registered */
export function withConversion(leads: DataRow[], patients: DataRow[], treatments: DataRow[], today: string): DataRow[] {
  const { cameOn } = createLeadConversion(patients, firstTreatmentDateByPatient(treatments, today))
  return leads.map((row) => ({ ...row, first_completed_date: cameOn(row) }))
}

export function withServiceCosts(services: DataRow[], rows: Omit<Parameters<typeof serviceCosts>[0], 'services'>): DataRow[] {
  const costs = new Map<string, ServiceCost>(serviceCosts({ ...rows, services }).map((cost) => [cost.id, cost]))
  return services.map((row) => {
    const cost = costs.get(String(row.id))!
    return {
      ...row,
      fixed_cost_cents: cost.fixed_cost_cents,
      variable_cost_cents: cost.variable_cost_cents,
      total_cost_cents: cost.total_cost_cents,
      profit_cents: cost.profit_cents,
      markup_pct: cost.markup_pct,
      margin_on_price_pct: cost.margin_on_price_pct,
    }
  })
}

/** A stock of 0 may be one that nobody counted, and only the Supplies screen knows which */
export const withStockStatus = (row: DataRow): DataRow => ({
  ...row,
  stock_status: supplyRow(row as unknown as Supply, '').stock_status,
})

/** Old equipment has its price and its useful life under other names, and Lara only knows these */
export const withDepreciation = (row: DataRow): DataRow => ({
  ...row,
  ...missingFigures(row),
  monthly_depreciation_cents: assetDepreciation(row),
})
