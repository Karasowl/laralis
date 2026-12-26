/**
 * Analytics: Profit Analysis
 *
 * GET /api/analytics/profit-analysis
 * Returns REAL profit: what was collected minus the recorded expenses and the lab and the specialists
 * of those treatments, which are paid also when nobody recorded it.
 *
 * KEY INSIGHT: Configured fixed costs (from fixed_costs table) are for PRICING services,
 * not for calculating real profit. Real profit = what you actually have in hand.
 *
 * The configured costs are returned for reference/comparison but NOT used in the real
 * profit. Every formula lives in lib/calc/profit.ts.
 */

import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import {
  collectedRevenueCents,
  completedBilledRevenueCents,
  prorateMonthlyAmountForRange,
} from '@/lib/calc/metrics'
import { normalizeAssetRecord } from '@/app/api/assets/asset-record'
import { calculateTotalMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { amountOfMonth } from '@/lib/calc/fixed-costs'
import { isOpenPast, openPastAppointments } from '@/lib/calc/open-appointments'
import { outsideLines, summarizeOutsideLines, type OutsideLine } from '@/lib/calc/outside-lines'
import { chargedCostsPeriod, firstActivityDate } from '@/lib/calc/period'
import { calculateProfit } from '@/lib/calc/profit'
import { getOwedCents } from '@/lib/calc/treatment-payment'
import { clinicToday, parseLocalDate, toClinicDateISO } from '@/lib/date-utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

interface ProfitRows {
  /** Completed treatments of the period. */
  treatments: ImportedRecord[]
  /** Expenses of the period. */
  expenses: ImportedRecord[]
  /** Monthly fixed costs and assets of the clinic, without dates. */
  fixedCosts: ImportedRecord[]
  assets: ImportedRecord[]
  /** Everything of the period in the agenda that is not completed. */
  appointments: ImportedRecord[]
  /** Lab and specialists of every completed treatment: their payments can be of another month. */
  outside: OutsideLine[]
  /** What the ones of the open appointments of the period would cost. */
  openOutsideCents: number
  /** Day of the first treatment or expense of the clinic. */
  firstRecord: string | null
}

/** Dates are YYYY-MM-DD, so comparing text matches the Postgres range filters. */
function isInRange(date: unknown, startDate: string | null, endDate: string | null): boolean {
  const day = String(date || '')
  return (!startDate || day >= startDate) && (!endDate || day <= endDate)
}

async function getProfitRowsFromConvex(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
): Promise<ProfitRows> {
  const [treatments, expenses, fixedCosts, assets, supplies, recipes] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('expenses', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('fixed_costs', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('assets', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('supplies', clinicId, 10000) as Promise<ImportedRecord[]>,
    // The recipes have no clinic. Only the lines with a supply of this one are read
    listConvexTable('service_supplies') as Promise<ImportedRecord[]>,
  ])
  const inPeriod = treatments.filter(row => isInRange(row.treatment_date, startDate, endDate))
  const today = toClinicDateISO()
  // As if they had been done, because the money that was paid for them is counted that way too
  const open = inPeriod.filter(row => isOpenPast(row, today)).map(row => ({ ...row, status: 'completed' }))

  return {
    treatments: inPeriod.filter(row => row.status === 'completed'),
    appointments: inPeriod.filter(row => row.status !== 'completed'),
    outside: outsideLines({ treatments, expenses, recipes, supplies }),
    openOutsideCents: summarizeOutsideLines(outsideLines({ treatments: open, expenses: [], recipes, supplies }), {}).missing_cents,
    expenses: expenses.filter(row => isInRange(row.expense_date, startDate, endDate)),
    fixedCosts,
    assets: assets.map(normalizeAssetRecord),
    firstRecord: firstActivityDate(treatments, expenses, today),
  }
}

async function getProfitRowsFromSupabase(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
): Promise<ProfitRows> {
  let treatmentsQuery = supabaseAdmin
    .from('treatments')
    .select('price_cents, amount_paid_cents, is_paid, is_refunded, status, variable_cost_cents')
    .eq('clinic_id', clinicId)
    .eq('status', 'completed')
  let expensesQuery = supabaseAdmin
    .from('expenses')
    .select('amount_cents')
    .eq('clinic_id', clinicId)

  if (startDate) {
    treatmentsQuery = treatmentsQuery.gte('treatment_date', startDate)
    expensesQuery = expensesQuery.gte('expense_date', startDate)
  }
  if (endDate) {
    treatmentsQuery = treatmentsQuery.lte('treatment_date', endDate)
    expensesQuery = expensesQuery.lte('expense_date', endDate)
  }

  const [treatments, expenses, fixedCosts, assets] = await Promise.all([
    treatmentsQuery,
    expensesQuery,
    supabaseAdmin.from('fixed_costs').select('amount_cents').eq('clinic_id', clinicId),
    supabaseAdmin.from('assets').select('purchase_price_cents, depreciation_months, purchase_date').eq('clinic_id', clinicId),
  ])
  for (const { error } of [treatments, expenses, fixedCosts, assets]) {
    if (error) throw error
  }

  return {
    treatments: treatments.data || [],
    expenses: expenses.data || [],
    fixedCosts: fixedCosts.data || [],
    assets: assets.data || [],
    appointments: [],
    outside: [],
    openOutsideCents: 0,
    firstRecord: startDate,
  }
}

/** Days of the period, both ends included. Without dates, the days of this month. */
function countPeriodDays(startDate: string | null, endDate: string | null): number {
  if (!startDate || !endDate) {
    const today = clinicToday()
    return new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  }
  const elapsed = parseLocalDate(endDate).getTime() - parseLocalDate(startDate).getTime()
  return Math.round(Math.abs(elapsed) / 86_400_000) + 1
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export const GET = withPermission('financial_reports.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const startDate = searchParams.get('start_date')
    const endDate = searchParams.get('end_date')
    const clinicId = context.clinicId

    const rows = shouldReturnConvexData('treatments')
      ? await getProfitRowsFromConvex(clinicId, startDate, endDate)
      : await getProfitRowsFromSupabase(clinicId, startDate, endDate)
    const { treatments, expenses, fixedCosts, assets, firstRecord } = rows

    const revenueCents = sum(treatments.map(collectedRevenueCents))
    const billedRevenueCents = sum(treatments.map(completedBilledRevenueCents))
    // Materials come from the treatments, NOT from the expenses. Those of a refunded
    // treatment were used too.
    const variableCostsCents = sum(treatments.map(row => row.variable_cost_cents || 0))
    const expensesCents = sum(expenses.map(row => row.amount_cents || 0))
    const outsideWork = summarizeOutsideLines(rows.outside, { from: startDate, to: endDate })

    const monthlyConfiguredFixedCents = sum(fixedCosts.map(row => row.amount_cents || 0))
    const monthlyDepreciationCents = calculateTotalMonthlyDepreciation(assets)
    // Neither the rent of the years before the clinic had records nor the one of the days to come
    const charged = startDate && endDate
      ? chargedCostsPeriod({ from: startDate, to: endDate }, { today: toClinicDateISO(), firstRecord })
      : null
    // Cost by cost, the same cents as the comparison of planned and actual costs. A rent that
    // went up leaves the months before with the one that they had
    const configuredFixedCents = charged
      ? sum(fixedCosts.map(row =>
          prorateMonthlyAmountForRange(month => amountOfMonth(row, month) ?? 0, charged.from, charged.to)))
      : monthlyConfiguredFixedCents
    // A chair bought today does not wear out the months before
    const depreciationCents = charged
      ? sum(assets.map(asset => {
          const purchased = String(asset.purchase_date || '').slice(0, 10)
          return prorateMonthlyAmountForRange(
            calculateTotalMonthlyDepreciation([asset]),
            purchased > charged.from ? purchased : charged.from,
            charged.to
          )
        }))
      : monthlyDepreciationCents

    return NextResponse.json({
      revenue_cents: revenueCents,
      billed_revenue_cents: billedRevenueCents,
      // The same balance as the treatments, so the panel and that screen say the same debt
      accounts_receivable_cents: sum(treatments.map(row => Math.min(
        getOwedCents(row).doneCents,
        completedBilledRevenueCents(row) - collectedRevenueCents(row)
      ))),
      costs: {
        // Registered expenses (what you actually paid)
        expenses_cents: expensesCents,
        // For reference: configured vs real
        variable_cents: variableCostsCents,
        configured_fixed_cents: configuredFixedCents,
        depreciation_cents: depreciationCents,
        total_cents: expensesCents
      },
      profits: calculateProfit({
        revenueCents,
        billedRevenueCents,
        variableCostsCents,
        expensesCents,
        missingOutsideCents: outsideWork.missing_cents,
        configuredFixedCents,
        depreciationCents,
      }),
      // What keeps the real profit from being complete
      open_appointments: {
        ...openPastAppointments(rows.appointments, toClinicDateISO()),
        outside_cents: rows.openOutsideCents,
      },
      // It is already out of the real profit, and somebody has to write it down
      outside_work: outsideWork,
      benchmarks: {
        gross_margin_target_pct: 85,        // 85-90% for dental clinics
        operating_margin_target_pct: 20,    // 15-25% for small clinics
        ebitda_margin_target_pct: 17.5,     // MGMA 2021 average
        overhead_ratio_target_pct: 63       // ADA recommendation
      },
      period: {
        start: startDate || null,
        end: endDate || null,
        days: countPeriodDays(startDate, endDate)
      },
      treatments_count: treatments.length,
      expenses_count: expenses.length,
      metadata: {
        monthly_configured_fixed_cents: monthlyConfiguredFixedCents,
        monthly_depreciation_cents: monthlyDepreciationCents,
        proration_factor: monthlyConfiguredFixedCents > 0 ? configuredFixedCents / monthlyConfiguredFixedCents : 0,
        explanation: 'Real profit = collected revenue - registered expenses - lab and specialists that are not registered. Gross and theoretical profit use completed billed revenue.'
      }
    })
  } catch (error) {
    console.error('Error in GET /api/analytics/profit-analysis:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
})
