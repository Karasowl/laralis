import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { withPermission } from '@/lib/middleware/with-permission'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { firstRecordDate, resolveAllTimeStart } from '@/lib/calc/period'
import { calculateVariableCostShare, resolveVariableCostWindow } from '@/lib/calc/variable-cost-share'
import { toClinicDateISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'


type ImportedRecord = Record<string, any>

export const GET = withPermission('break_even.view', async (request, context) => {
  try {
    const searchParams = request.nextUrl.searchParams
    const today = toClinicDateISO()
    const from = searchParams.get('from')
    const to = searchParams.get('to')

    let data: ImportedRecord[] | null = null
    let period = resolveVariableCostWindow({ today, from, to })

    if (shouldReturnConvexData('treatments')) {
      const rows = await listConvexDocumentsByClinic('treatments', context.clinicId, 10000) as ImportedRecord[]
      const completed = rows.filter(row => row.status === 'completed')
      const firstRecord = firstRecordDate(completed.map(row => row.treatment_date), today)
      period = resolveVariableCostWindow({
        today,
        from: from && resolveAllTimeStart(from, { today, firstRecord }),
        to,
      })
      data = completed.filter(row => {
        const date = String(row.treatment_date || '').slice(0, 10)
        return date >= period.from && date <= period.to
      })
    } else {
      const result = await supabaseAdmin
        .from('treatments')
        .select('price_cents, variable_cost_cents, status, is_refunded')
        .eq('clinic_id', context.clinicId)
        .eq('status', 'completed')
        .gte('treatment_date', period.from)
        .lte('treatment_date', period.to)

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
