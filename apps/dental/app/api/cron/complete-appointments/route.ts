import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireCronAuth } from '@/lib/cron-auth'
import { getClinicToday } from '@/lib/calendar/clinic-time'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, listConvexTable, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { pickFirstVisit } from '@/lib/patients/first-visit'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // A clinic may turn this on with months of backlog

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord) {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

/** The first visit of a patient is the day of their first completed treatment */
async function recordFirstVisit(patient: ImportedRecord | undefined, day: string) {
  if (!patient) return
  const firstVisit = pickFirstVisit(patient, [day])
  if (firstVisit === (patient.first_visit_date?.slice(0, 10) || null)) return
  await patchConvexDocumentByLegacyId('patients', patient.id, {
    first_visit_date: firstVisit,
    updated_at: new Date().toISOString(),
  })
  patient.first_visit_date = firstVisit
}

async function completeInConvex(clinicIds: string[], today: string) {
  const readAll = async (table: string) => (await Promise.all(
    clinicIds.map((clinicId) => listConvexDocumentsByClinic(table, clinicId) as Promise<ImportedRecord[]>)
  )).flat()
  const isPast = (row: ImportedRecord | null): row is ImportedRecord =>
    ['pending', 'scheduled'].includes(row?.status) && Boolean(row?.treatment_date) && row?.treatment_date.slice(0, 10) < today

  const [treatments, patients] = await Promise.all([readAll('treatments'), readAll('patients')])
  const patientsById = new Map(patients.map((row) => [row.id, row]))
  const past = treatments.filter(isPast).sort((a, b) => a.treatment_date.localeCompare(b.treatment_date))

  // One at a time, so a clinic with a long backlog does not flood the database
  let updated = 0
  let failed = 0
  for (const { id } of past) {
    try {
      // Somebody may have cancelled it or moved it since the list was read
      const row = await getConvexDocumentByLegacyId('treatments', id) as ImportedRecord | null
      if (!isPast(row)) continue
      // First, because what is left pending when the time runs out is done the next day
      await recordFirstVisit(patientsById.get(row.patient_id), row.treatment_date.slice(0, 10))
      await patchConvexDocumentByLegacyId('treatments', id, {
        status: 'completed',
        updated_at: new Date().toISOString(),
      })
      updated += 1
    } catch (error) {
      failed += 1
      console.error(`[cron/complete-appointments] Could not complete ${id}:`, error)
    }
  }
  return { updated, failed }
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
