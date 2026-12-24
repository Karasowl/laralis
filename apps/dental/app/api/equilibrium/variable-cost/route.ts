import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { calculateVariableCostShare, resolveVariableCostWindow } from '@/lib/calc/variable-cost-share'
import { toClinicDateISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'


type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

// Replicates the exact Supabase read for the variable-cost branch:
//   .from('treatments')
//     .eq('clinic_id', clinicId).eq('status', 'completed')
//     .gte('treatment_date', fromISO).lte('treatment_date', toISO)
// Date columns are ISO date strings (YYYY-MM-DD), so lexicographic string
// comparison matches Postgres range filtering for the same format.
async function getVariableCostTreatmentsFromConvex(
  clinicId: string,
  fromISO: string,
  toISO: string
) {
  const rows = (await listConvexDocumentsByClinic('treatments', clinicId, 10000)) as ImportedRecord[]

  return rows
    .filter((row) => {
      if (String(row.status || '') !== 'completed') return false
      const treatmentDate = String(row.treatment_date || '')
      if (!treatmentDate) return false
      return treatmentDate >= fromISO && treatmentDate <= toISO
    })
    .map(normalizeConvexRecord)
}

export const GET = withPermission('break_even.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const period = resolveVariableCostWindow({
      today: toClinicDateISO(),
      from: searchParams.get('from'),
      to: searchParams.get('to'),
    })
    const { from: fromISO, to: toISO } = period

    let data: ImportedRecord[] | null = null

    if (shouldReturnConvexData('treatments')) {
      data = await getVariableCostTreatmentsFromConvex(context.clinicId, fromISO, toISO)
    } else {
      const result = await supabaseAdmin
        .from('treatments')
        .select('price_cents, variable_cost_cents, status, is_refunded')
        .eq('clinic_id', context.clinicId)
        .eq('status', 'completed')
        .gte('treatment_date', fromISO)
        .lte('treatment_date', toISO)

      if (result.error) {
        console.error('[equilibrium/variable-cost] Failed to fetch treatments', result.error)
        return NextResponse.json(
          { error: 'Failed to fetch variable cost data', message: result.error.message },
          { status: 500 }
        )
      }

      data = result.data
    }

    const share = calculateVariableCostShare(data || [])

    return NextResponse.json({
      data: {
        variableCostPercentage: share.percentage,
        revenueCents: share.revenueCents,
        variableCostCents: share.variableCostCents,
        sampleSize: share.sampleSize,
        period
      }
    })
  } catch (error) {
    console.error('Unexpected error in GET /api/equilibrium/variable-cost:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
})
