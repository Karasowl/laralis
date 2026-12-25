import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { readCampaignRows } from '@/app/api/marketing/campaigns/campaign-rows'
import { buildChannelRoi } from '@/lib/calc/channel-roi'
import { clinicToday, formatDateToISO, toClinicDateISO } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'

/**
 * GET /api/analytics/channel-roi
 *
 * Return of the campaigns that are not archived, with the same rows and the same rule as
 * /api/marketing/campaigns/roi, ordered from the best to the worst.
 *
 * IMPORTANT: This API shows ROI for marketing_campaigns (real campaigns created by user),
 * NOT patient_sources (dummy data auto-created by triggers).
 *
 * Query params:
 * - clinicId: UUID (opcional, se obtiene del contexto)
 * - period: number (días, default: 30)
 * - startDate: YYYY-MM-DD (optional)
 * - endDate: YYYY-MM-DD (optional)
 */
export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const searchParams = request.nextUrl.searchParams

    // Resolver contexto de clínica
    const ctx = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore
    })

    if ('error' in ctx) {
      return NextResponse.json(
        { error: ctx.error.message },
        { status: ctx.error.status }
      )
    }

    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'campaigns.view')
    if (forbidden) return forbidden

    // Parse date range - supports explicit dates or period lookback
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const period = parseInt(searchParams.get('period') || '30', 10)

    let startDateStr: string
    let endDateStr: string

    if (startDateParam && endDateParam) {
      startDateStr = startDateParam
      endDateStr = endDateParam
    } else {
      // Fall back to period lookback
      const startDate = clinicToday()
      startDate.setDate(startDate.getDate() - period)
      startDateStr = formatDateToISO(startDate)
      endDateStr = toClinicDateISO()
    }

    // Advertising dated later this month has not brought anyone yet
    const today = toClinicDateISO()
    const dates = { from: startDateStr, to: endDateStr < today ? endDateStr : today }
    const rows = await readCampaignRows(clinicId, dates)
    const campaigns = rows.campaigns.filter(campaign => !campaign.is_archived)
    const isEmpty = campaigns.length === 0
    const { channels, summary } = buildChannelRoi({ ...dates, ...rows, campaigns })

    return NextResponse.json({
      period,
      dateRange: {
        start: startDateStr,
        end: endDateStr
      },
      channels,
      isEmpty,
      ...(isEmpty ? { message: 'no_campaigns' } : {}),
      summary: isEmpty ? { ...summary, totalMarketingExpensesCents: 0 } : summary
    })
  } catch (error: any) {
    // Log full Supabase error server-side (stack, code, hint, details)
    // but DON'T leak DB internals to the client — that helped attackers
    // map our schema during the v0.3.x debugging window.
    console.error('[channel-roi] Error:', {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
      stack: error?.stack,
    })
    return NextResponse.json(
      { error: 'Failed to calculate channel ROI' },
      { status: 500 }
    )
  }
}
