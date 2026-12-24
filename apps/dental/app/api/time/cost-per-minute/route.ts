import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { calculateTotalMonthlyDepreciation } from '@/lib/calc/depreciacion'
import { readWorkSchedule, type TimeSettingsRow } from '@/lib/calc/time-settings'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

type CostPerMinuteInputs = {
  time: TimeSettingsRow | null
  fixedCosts: Array<{ amount_cents?: number }>
  assets: Array<{ purchase_price_cents?: number; depreciation_months?: number }>
}

// Pure calc shared by both the Supabase and Convex read paths.
function computeCostPerMinute({ time, fixedCosts, assets }: CostPerMinuteInputs) {
  const monthlyFixedCostsCents = (fixedCosts || []).reduce((sum, c) => sum + (c.amount_cents || 0), 0)
    + calculateTotalMonthlyDepreciation(assets || [])

  let perMinute = 0
  let perHour = 0
  let effectiveMinutes = 0
  let minutesMonth = 0
  const schedule = readWorkSchedule(time)

  if (schedule) {
    minutesMonth = schedule.workDaysPerMonth * schedule.hoursPerDay * 60
    effectiveMinutes = Math.round(minutesMonth * schedule.productivity)
    if (effectiveMinutes > 0 && monthlyFixedCostsCents > 0) {
      perMinute = Math.round(monthlyFixedCostsCents / effectiveMinutes)
      perHour = Math.round((monthlyFixedCostsCents * 60) / effectiveMinutes)
    }
  }

  return {
    data: {
      per_minute_cents: perMinute,
      per_hour_cents: perHour,
      monthly_fixed_cents: monthlyFixedCostsCents,
      effective_minutes_per_month: effectiveMinutes,
      inputs: schedule ? {
        work_days: schedule.workDaysPerMonth,
        hours_per_day: schedule.hoursPerDay,
        real_pct: schedule.productivity,
        real_pct_mode: 'decimal',
        minutes_per_month: minutesMonth,
      } : null
    }
  }
}

async function getCostPerMinuteInputsFromConvex(clinicId: string): Promise<CostPerMinuteInputs> {
  const [timeRowsRaw, fixedRowsRaw, assetRowsRaw] = await Promise.all([
    listConvexDocumentsByClinic('settings_time', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('fixed_costs', clinicId, 10000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('assets', clinicId, 10000) as Promise<ImportedRecord[]>,
  ])

  // Mirror supabase: pick the most recently updated settings_time row (order by real_pct source columns).
  const timeRows = (timeRowsRaw || []).map(normalizeConvexRecord)
  const sortedTime = timeRows.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
  const time = (sortedTime[0] as TimeSettingsRow | undefined) ?? null

  const fixedCosts = (fixedRowsRaw || []).map(normalizeConvexRecord).map((row) => ({
    amount_cents: row.amount_cents,
  }))

  const assets = (assetRowsRaw || []).map(normalizeConvexRecord).map((row) => ({
    purchase_price_cents: row.purchase_price_cents,
    depreciation_months: row.depreciation_months,
  }))

  return { time, fixedCosts, assets }
}

export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()

    const ctx = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore,
    })
    if ('error' in ctx) return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'break_even.view')
    if (forbidden) return forbidden

    // Flag-gated Convex read path. Defaults to Supabase, so production is unaffected until flipped.
    if (shouldReturnConvexData('settings_time')) {
      const inputs = await getCostPerMinuteInputsFromConvex(clinicId)
      return NextResponse.json(computeCostPerMinute(inputs))
    }

    // Time settings
    const { data: time, error: timeErr } = await supabaseAdmin
      .from('settings_time')
      .select('work_days, hours_per_day, real_pct')
      .eq('clinic_id', clinicId)
      .limit(1)
      .maybeSingle()

    if (timeErr) {
      console.error('cost-per-minute: time settings error', timeErr)
    }

    // Fixed costs total
    const { data: fixedCosts, error: fixedErr } = await supabaseAdmin
      .from('fixed_costs')
      .select('amount_cents')
      .eq('clinic_id', clinicId)

    if (fixedErr) console.error('cost-per-minute: fixed costs error', fixedErr)

    // Assets monthly depreciation
    const { data: assets, error: assetsErr } = await supabaseAdmin
      .from('assets')
      .select('purchase_price_cents, depreciation_months')
      .eq('clinic_id', clinicId)

    if (assetsErr) console.error('cost-per-minute: assets error', assetsErr)

    return NextResponse.json(computeCostPerMinute({
      time: time ?? null,
      fixedCosts: fixedCosts || [],
      assets: assets || [],
    }))
  } catch (e) {
    console.error('GET /api/time/cost-per-minute error', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
