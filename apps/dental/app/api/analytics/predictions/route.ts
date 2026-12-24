import { NextRequest, NextResponse } from 'next/server'
import { resolveClinicContext } from '@/lib/clinic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { cookies } from 'next/headers'
import { generatePrediction } from '@/lib/calc/predictions'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { completedBilledRevenueCents } from '@/lib/calc/metrics'
import { clinicToday, formatDateToISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

/** Income of the treatments that were done and not refunded. Dates are YYYY-MM-DD. */
function toIncomeRows(rows: ImportedRecord[], startDate: string, endDate: string) {
  return rows
    .filter((row) => {
      const date = String(row.treatment_date || '')
      return date >= startDate && date <= endDate && completedBilledRevenueCents(row) > 0
    })
    .map((row) => ({
      price_cents: completedBilledRevenueCents(row),
      treatment_date: String(row.treatment_date),
    }))
}

/**
 * GET /api/analytics/predictions
 * Returns revenue predictions based on historical treatment data
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const cookieStore = cookies()

    // Resolve clinic context
    const clinicContext = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      )
    }

    const { clinicId, userId } = clinicContext
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'financial_reports.view')
    if (forbidden) return forbidden

    // The last 12 complete months: the one in progress would look like a fall
    const today = clinicToday()
    const startDate = formatDateToISO(new Date(today.getFullYear(), today.getMonth() - 12, 1))
    const endDate = formatDateToISO(new Date(today.getFullYear(), today.getMonth(), 0))

    if (shouldReturnConvexData('treatments')) {
      const rows = await listConvexDocumentsByClinic('treatments', clinicId, 10000) as ImportedRecord[]
      const convexPrediction = generatePrediction(toIncomeRows(rows, startDate, endDate))

      if (!convexPrediction) {
        return NextResponse.json({
          data: null,
          message: 'Insufficient data for predictions',
          minimumMonthsRequired: 1,
        })
      }

      return NextResponse.json({
        data: {
          nextMonth: convexPrediction.nextMonth,
          nextQuarter: convexPrediction.nextQuarter,
          yearEnd: convexPrediction.yearEnd,
          confidence: convexPrediction.confidence,
          trend: convexPrediction.trend.direction,
          monthsOfData: convexPrediction.monthsOfData,
        },
      })
    }

    const { data: treatments, error } = await supabaseAdmin
      .from('treatments')
      .select('price_cents, treatment_date, status, is_refunded')
      .eq('clinic_id', clinicId)
      .gte('treatment_date', startDate)
      .lte('treatment_date', endDate)

    if (error) {
      console.error('[predictions] Error fetching treatments:', error)
      return NextResponse.json(
        { error: 'Failed to fetch treatment data', message: error.message },
        { status: 500 }
      )
    }

    // Generate prediction
    const prediction = generatePrediction(toIncomeRows(treatments || [], startDate, endDate))

    if (!prediction) {
      return NextResponse.json({
        data: null,
        message: 'Insufficient data for predictions',
        minimumMonthsRequired: 1,
      })
    }

    return NextResponse.json({
      data: {
        nextMonth: prediction.nextMonth,
        nextQuarter: prediction.nextQuarter,
        yearEnd: prediction.yearEnd,
        confidence: prediction.confidence,
        trend: prediction.trend.direction,
        monthsOfData: prediction.monthsOfData,
      },
    })
  } catch (error) {
    console.error('[predictions] Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
