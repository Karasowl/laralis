import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { cookies } from 'next/headers'
import { getTranslations } from 'next-intl/server'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import { buildServiceBreakdown } from '@/lib/calc/service-breakdown'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'


export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const sp = request.nextUrl.searchParams
    const ctx = await resolveClinicContext({ requestedClinicId: sp.get('clinicId'), cookieStore })
    if ('error' in ctx) return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'financial_reports.view')
    if (forbidden) return forbidden

    const dateFrom = sp.get('date_from')
    const dateTo = sp.get('date_to')

    const now = clinicToday()
    let start: Date
    let end: Date
    if (dateFrom && dateTo) {
      start = parseLocalDate(dateFrom)
      end = parseLocalDate(dateTo)
      end.setHours(23, 59, 59, 999)
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1)
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    }

    const startISO = formatDateToISO(start)
    const endISO = formatDateToISO(end)
    const t = await getTranslations('dashboardComponents.serviceROI')

    if (shouldReturnConvexData('dashboard')) {
      const [allTreatments, services] = await Promise.all([
        listConvexDocumentsByClinic('treatments', clinicId),
        listConvexDocumentsByClinic('services', clinicId),
      ])
      const inPeriod = (allTreatments as any[]).filter((treatment) => {
        const treatmentDate = String(treatment.treatment_date || '')
        return treatmentDate >= startISO && treatmentDate <= endISO
      })

      return NextResponse.json({
        categories: buildServiceBreakdown(inPeriod, services as any[], t('unknownService'))
      })
    }

    // Fetch completed treatments within period
    const { data: treatments, error: tErr } = await supabaseAdmin
      .from('treatments')
      .select('price_cents, amount_paid_cents, is_paid, is_refunded, treatment_date, status, service_id, variable_cost_cents, fixed_cost_per_minute_cents, minutes, duration_minutes')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', startISO)
      .lte('treatment_date', endISO)

    if (tErr) throw tErr

    const { data: services, error: sErr } = await supabaseAdmin
      .from('services')
      .select('id, name, category')
      .eq('clinic_id', clinicId)
    if (sErr) throw sErr

    return NextResponse.json({
      categories: buildServiceBreakdown(treatments || [], services || [], t('unknownService'))
    })
  } catch (err) {
    console.error('charts/categories error', err)
    return NextResponse.json({ error: 'Failed to compute category chart' }, { status: 500 })
  }
}
