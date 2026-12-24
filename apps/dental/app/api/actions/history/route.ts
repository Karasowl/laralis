/** Changes and reports made with Lara, newest first. They carry finances, so they need that permission. */
import { NextRequest, NextResponse } from 'next/server'
import { laraAccess } from '@/lib/ai/access'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

export const dynamic = 'force-dynamic'

const MAX_ROWS = 100
const ROW_CAP = 10_000

type Row = Record<string, any>

async function readLog(clinicId: string): Promise<Row[]> {
  if (shouldReturnConvexData('action_logs')) {
    return (await listConvexDocumentsByClinic('action_logs', clinicId, ROW_CAP)) as Row[]
  }
  const { data, error } = await supabaseAdmin.from('action_logs').select('*').eq('clinic_id', clinicId)
  if (error) throw new Error(`Could not read the action log: ${error.message}`)
  return data ?? []
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const clinicId = searchParams.get('clinic_id')
  if (!clinicId) return NextResponse.json({ error: 'clinic_id is required' }, { status: 400 })

  try {
    const access = await laraAccess(clinicId, ['lara.use_query_mode', 'financial_reports.view'])
    if (access.denied) return access.denied

    const filters = {
      action: searchParams.get('action') ?? undefined,
      userId: searchParams.get('user_id') ?? undefined,
      startDate: searchParams.get('start_date') ?? undefined,
      endDate: searchParams.get('end_date') ?? undefined,
    }
    const data = (await readLog(access.clinicId))
      .filter(
        (row) =>
          (!filters.action || row.action_type === filters.action) &&
          (!filters.userId || row.user_id === filters.userId) &&
          (!filters.startDate || String(row.executed_at) >= filters.startDate) &&
          (!filters.endDate || String(row.executed_at) <= filters.endDate)
      )
      .sort((a, b) => String(b.executed_at).localeCompare(String(a.executed_at)))
      .slice(0, MAX_ROWS)
      .map((row) => ({
        success: row.success,
        action: row.action_type,
        params: row.params,
        result: row.result,
        error: row.error_code
          ? { code: row.error_code, message: row.error_message, details: row.error_details }
          : undefined,
        executed_at: row.executed_at,
        executed_by: row.user_id,
      }))
    return NextResponse.json({ success: true, data, count: data.length, filters })
  } catch (error) {
    console.error('[API /actions/history] Error:', error)
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR' } }, { status: 500 })
  }
}
