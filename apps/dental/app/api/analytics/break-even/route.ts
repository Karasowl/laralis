/**
 * Analytics: Break-Even Analysis
 *
 * GET /api/analytics/break-even
 * Calculates break-even point and profitability metrics
 */

import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { normalizeAssetRecord } from '@/app/api/assets/asset-record'
import { calculateTotalMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { completedBilledRevenueCents } from '@/lib/calc/metrics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

type BreakEvenTreatmentRow = {
  price_cents: number | null
  variable_cost_cents: number | null
  is_refunded?: boolean | null
}

type BreakEvenAssetRow = {
  purchase_price_cents: number | null
  depreciation_months: number | null
}

type BreakEvenFixedCostRow = {
  amount_cents: number | null
}

/**
 * Completed treatments of the range, fixed costs and assets of the clinic.
 * Date bounds are lexicographic-safe on YYYY-MM-DD strings (gte/lte = >=/<=).
 */
async function getBreakEvenDataFromConvex(
  clinicId: string,
  startDate: string | null,
  endDate: string | null
): Promise<{ treatments: BreakEvenTreatmentRow[]; fixedCosts: BreakEvenFixedCostRow[]; assets: BreakEvenAssetRow[] }> {
  const [treatmentRows, fixedCostRows, assetRows] = await Promise.all([
    listConvexDocumentsByClinic('treatments', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('fixed_costs', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('assets', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  const treatments = (treatmentRows || [])
    .map(normalizeConvexRecord)
    .filter((row) => {
      if (row.status !== 'completed') return false
      const treatmentDate = String(row.treatment_date || '')
      if (startDate && treatmentDate < startDate) return false
      if (endDate && treatmentDate > endDate) return false
      return true
    })
    .map((row) => ({
      price_cents: row.price_cents ?? null,
      variable_cost_cents: row.variable_cost_cents ?? null,
      is_refunded: row.is_refunded === true,
    }))

  const fixedCosts = (fixedCostRows || [])
    .map(normalizeConvexRecord)
    .map((row) => ({ amount_cents: row.amount_cents ?? null }))

  return { treatments, fixedCosts, assets: (assetRows || []).map(normalizeAssetRecord) }
}

export const GET = withPermission('break_even.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const startDate = searchParams.get('start_date')
    const endDate = searchParams.get('end_date')
    const clinicId = context.clinicId

    let treatments: BreakEvenTreatmentRow[] | null
    let fixedCosts: BreakEvenFixedCostRow[] | null
    let assets: BreakEvenAssetRow[] | null

    if (shouldReturnConvexData('treatments')) {
      const convexData = await getBreakEvenDataFromConvex(clinicId, startDate, endDate)
      treatments = convexData.treatments
      fixedCosts = convexData.fixedCosts
      assets = convexData.assets
    } else {
      // Get revenue from treatments
      let treatmentsQuery = supabaseAdmin
        .from('treatments')
        .select('price_cents, variable_cost_cents, is_refunded')
        .eq('clinic_id', clinicId)
        .eq('status', 'completed')

      if (startDate) treatmentsQuery = treatmentsQuery.gte('treatment_date', startDate)
      if (endDate) treatmentsQuery = treatmentsQuery.lte('treatment_date', endDate)

      const { data: treatmentsData, error: treatmentsError } = await treatmentsQuery
      if (treatmentsError) throw treatmentsError

      // Get fixed costs
      const { data: fixedCostsData, error: fixedCostsError } = await supabaseAdmin
        .from('fixed_costs')
        .select('amount_cents, frequency')
        .eq('clinic_id', clinicId)

      if (fixedCostsError) throw fixedCostsError

      const { data: assetsData, error: assetsError } = await supabaseAdmin
        .from('assets')
        .select('purchase_price_cents, depreciation_months')
        .eq('clinic_id', clinicId)

      if (assetsError) throw assetsError

      treatments = treatmentsData
      fixedCosts = fixedCostsData
      assets = assetsData
    }

    // Calculate totals
    const sales = (treatments || []).filter(row => row.is_refunded !== true)
    const totalRevenue = sales.reduce(
      (sum, row) => sum + completedBilledRevenueCents({ ...row, status: 'completed' }),
      0
    )

    const totalVariableCosts =
      treatments?.reduce((sum, t) => sum + (t.variable_cost_cents || 0), 0) || 0

    const totalFixedCosts = (fixedCosts || []).reduce((sum, fc) => sum + (fc.amount_cents || 0), 0)
      + calculateTotalMonthlyDepreciation(assets || [])

    const totalCosts = totalVariableCosts + totalFixedCosts
    const profit = totalRevenue - totalCosts

    // Calculate contribution margin
    const contributionMargin = totalRevenue - totalVariableCosts
    const contributionMarginRatio =
      totalRevenue > 0 ? (contributionMargin / totalRevenue) * 100 : 0

    // Calculate break-even point (in revenue)
    const breakEvenRevenue =
      contributionMarginRatio > 0 ? totalFixedCosts / (contributionMarginRatio / 100) : 0

    // Calculate how many treatments needed for break-even
    const avgRevenuePerTreatment = sales.length > 0 ? totalRevenue / sales.length : 0

    const breakEvenTreatments =
      avgRevenuePerTreatment > 0 ? Math.ceil(breakEvenRevenue / avgRevenuePerTreatment) : 0

    // Calculate profitability ratio
    const profitabilityRatio = totalRevenue > 0 ? (profit / totalRevenue) * 100 : 0

    return NextResponse.json({
      revenue_cents: totalRevenue,
      fixed_costs_cents: totalFixedCosts,
      variable_costs_cents: totalVariableCosts,
      total_costs_cents: totalCosts,
      profit_cents: profit,
      contribution_margin_cents: contributionMargin,
      contribution_margin_ratio: Math.round(contributionMarginRatio * 10) / 10,
      profitability_ratio: Math.round(profitabilityRatio * 10) / 10,
      break_even_revenue_cents: Math.round(breakEvenRevenue),
      break_even_treatments: breakEvenTreatments,
      current_treatments: treatments?.length || 0,
      period: {
        start: startDate || null,
        end: endDate || null,
      },
    })
  } catch (error) {
    console.error('[API /analytics/break-even] Error:', error)
    return NextResponse.json(
      {
        error: 'Failed to calculate break-even',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
})
