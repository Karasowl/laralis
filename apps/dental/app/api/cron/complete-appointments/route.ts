import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireCronAuth } from '@/lib/cron-auth'
import { getClinicToday } from '@/lib/calendar/clinic-time'
import { listConvexDocumentsByClinic, listConvexTable, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'

export const dynamic = 'force-dynamic'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

/** The first visit of a patient is the day of their first completed treatment */
async function recordFirstVisits(completed: ImportedRecord[]) {
  const firstDays = new Map<string, string>()
  for (const { patient_id, treatment_date } of completed) {
    const day = treatment_date.slice(0, 10)
    const earlier = firstDays.get(patient_id)
    if (patient_id && (!earlier || day < earlier)) firstDays.set(patient_id, day)
  }

  const clinicIds = Array.from(new Set(completed.map((row) => String(row.clinic_id))))
  const patients = (await Promise.all(
    clinicIds.map((clinicId) => listConvexDocumentsByClinic('patients', clinicId) as Promise<ImportedRecord[]>)
  )).flat()
  for (const { id, first_visit_date } of patients) {
    const day = firstDays.get(id)
    if (!day || (first_visit_date && first_visit_date <= day)) continue
    await patchConvexDocumentByLegacyId('patients', id, { first_visit_date: day, updated_at: new Date().toISOString() })
  }
}

async function completeInConvex(clinicIds: string[], today: string) {
  const treatments = (await Promise.all(
    clinicIds.map((clinicId) => listConvexDocumentsByClinic('treatments', clinicId) as Promise<ImportedRecord[]>)
  )).flat()
  const past = treatments.filter((row) =>
    ['pending', 'scheduled'].includes(row.status) && row.treatment_date && row.treatment_date.slice(0, 10) < today
  )

  // One at a time, so a clinic with a long backlog does not flood the database
  const completed: ImportedRecord[] = []
  for (const row of past) {
    try {
      await patchConvexDocumentByLegacyId('treatments', row.id, {
        status: 'completed',
        updated_at: new Date().toISOString(),
      })
      completed.push(row)
    } catch (error) {
      console.error(`[cron/complete-appointments] Could not complete ${row.id}:`, error)
    }
  }

  try {
    await recordFirstVisits(completed)
  } catch (error) {
    // The appointments are completed already, and that is what this task is for
    console.error('[cron/complete-appointments] Could not record the first visits:', error)
  }
  return { updated: completed.length, failed: past.length - completed.length }
}

/**
 * Cron endpoint to auto-complete past appointments.
 * Only affects clinics that have auto_complete_appointments enabled.
 *
 * Schedule: 1 0 * * * (daily at 00:01 UTC, 18:01 in Mexico)
 * Vercel Cron will call this endpoint automatically.
 */
export async function GET(request: NextRequest) {
  try {
    const denied = requireCronAuth(request)
    if (denied) return denied

    // Get clinics with auto-complete enabled. clinics has no clinic_id column
    // (keyed by id) and this read is workspace-agnostic, so the Convex branch
    // reads the whole table and filters in JS. Flag-gated, default Supabase.
    let clinics: Array<{ id: any }> | null
    if (shouldReturnConvexData('clinics')) {
      clinics = (await listConvexTable('clinics', 10000) as ImportedRecord[])
        .map(normalizeConvexRecord)
        .filter((row) => row.auto_complete_appointments === true)
        .map((row) => ({ id: row.id }))
    } else {
      const { data, error: clinicsError } = await supabaseAdmin
        .from('clinics')
        .select('id')
        .eq('auto_complete_appointments', true)

      if (clinicsError) {
        console.error('[cron/complete-appointments] Error fetching clinics:', clinicsError)
        return NextResponse.json({ error: 'Failed to fetch clinics' }, { status: 500 })
      }
      clinics = data
    }

    if (!clinics || clinics.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No clinics with auto-complete enabled',
        updated: 0
      })
    }

    const clinicIds = clinics.map(c => c.id)

    // Today in the clinic. It runs at 18:01 in Mexico, when UTC is already in the next day and
    // would complete the appointments of tonight before they happen
    const today = getClinicToday()

    if (shouldUseConvexOnlyWritePath('treatments')) {
      const { updated, failed } = await completeInConvex(clinicIds, today)
      return NextResponse.json(
        { success: failed === 0, updated, ...(failed > 0 && { failed }), clinics: clinicIds.length },
        { status: failed === 0 ? 200 : 500 }
      )
    }

    // Update past appointments to completed
    // Only affects pending/scheduled appointments from before today
    const { data: updated, error: updateError } = await supabaseAdmin
      .from('treatments')
      .update({
        status: 'completed',
        updated_at: new Date().toISOString()
      })
      .lt('treatment_date', today)
      .in('status', ['pending', 'scheduled'])
      .in('clinic_id', clinicIds)
      .select('id')

    if (updateError) {
      console.error('[cron/complete-appointments] Error updating treatments:', updateError)
      return NextResponse.json({ error: 'Failed to update treatments' }, { status: 500 })
    }

    const count = updated?.length || 0
    console.info(`[cron/complete-appointments] Auto-completed ${count} appointments for ${clinicIds.length} clinics`)

    return NextResponse.json({
      success: true,
      updated: count,
      clinics: clinicIds.length
    })
  } catch (error) {
    console.error('[cron/complete-appointments] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
