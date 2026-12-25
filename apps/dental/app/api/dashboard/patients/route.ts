import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { listConvexDocumentsByClinic } from '@/lib/convex/server';
import { shouldReturnConvexData } from '@/lib/data-backend';
import {
  countCompletedVisits,
  countCompletedVisitsInRange,
  countUniqueCompletedPatientsInRange,
  firstTreatmentDateByPatient,
} from '@/lib/calc/patient-metrics'
import { getFirstTreatmentDateByPatient, patientsAcquiredInRange } from '@/lib/calc/patient-acquisition'
import { clinicToday, formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export const dynamic = 'force-dynamic'


export async function GET(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const sp = request.nextUrl.searchParams
    const ctx = await resolveClinicContext({ requestedClinicId: sp.get('clinicId'), cookieStore })
    if ('error' in ctx) return NextResponse.json({ error: ctx.error.message }, { status: ctx.error.status })
    const { clinicId, userId } = ctx
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view')
    if (forbidden) return forbidden

    const rawPeriod = sp.get('period') || 'month'
    // Support both naming conventions: date_from/date_to and startDate/endDate
    const dateFrom = sp.get('date_from') || sp.get('startDate')
    const dateTo = sp.get('date_to') || sp.get('endDate')
    // If explicit dates are provided, use them as custom range (overrides period)
    const period = (dateFrom && dateTo) ? 'custom' : rawPeriod

    const now = clinicToday()
    let start: Date
    let end: Date
    if (dateFrom && dateTo) {
      // Use explicit dates when provided (regardless of period)
      start = parseLocalDate(dateFrom)
      end = parseLocalDate(dateTo)
      end.setHours(23, 59, 59, 999)
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1)
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    }

    if (shouldReturnConvexData('dashboard')) {
      const patients = await listConvexDocumentsByClinic('patients', clinicId)
      const treatments = await listConvexDocumentsByClinic('treatments', clinicId)

      const startDate = formatDateToISO(start)
      const endDate = formatDateToISO(end)
      const newly = patientsAcquiredInRange(firstTreatmentDateByPatient(treatments), startDate, endDate).size
      const today = formatDateToISO(now)
      const activeStart = clinicToday()
      activeStart.setDate(activeStart.getDate() - 90)
      const activeStartDate = formatDateToISO(activeStart)

      const attendedCount = countUniqueCompletedPatientsInRange(
        treatments,
        startDate,
        endDate
      )

      const activeCount = countUniqueCompletedPatientsInRange(treatments, activeStartDate, today)

      return NextResponse.json({
        patients: {
          total: patients.length,
          new: newly,
          attended: attendedCount,
          visits: countCompletedVisitsInRange(treatments, startDate, endDate),
          active: activeCount,
        }
      })
    }

    const { count: total, error: totalErr } = await supabaseAdmin
      .from('patients')
      .select('id', { count: 'exact', head: true })
      .eq('clinic_id', clinicId)
    if (totalErr) throw totalErr

    const startISO = formatDateToISO(start)
    const endISO = formatDateToISO(end)
    const firstTreatmentByPatient = await getFirstTreatmentDateByPatient(clinicId)
    const newly = patientsAcquiredInRange(firstTreatmentByPatient, startISO, endISO).size

    // Pacientes ATENDIDOS en el periodo (con tratamiento) - ISSUE-004
    const { data: treatedPatients, error: treatedErr } = await supabaseAdmin
      .from('treatments')
      .select('patient_id, treatment_date, status')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', startISO)
      .lte('treatment_date', endISO)
    if (treatedErr) throw treatedErr

    // Contar pacientes únicos atendidos
    const uniquePatientIds = new Set(treatedPatients?.map(t => t.patient_id) || [])
    const attendedCount = uniquePatientIds.size

    // Pacientes activos (con tratamiento en últimos 90 días)
    const activeStart = clinicToday()
    activeStart.setDate(activeStart.getDate() - 90)
    const { data: activePatients, error: activeErr } = await supabaseAdmin
      .from('treatments')
      .select('patient_id')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed')
      .gte('treatment_date', formatDateToISO(activeStart))
      .lte('treatment_date', formatDateToISO(now))
    if (activeErr) throw activeErr

    const uniqueActiveIds = new Set(activePatients?.map(t => t.patient_id) || [])
    const activeCount = uniqueActiveIds.size

    return NextResponse.json({
      patients: {
        total: total || 0,           // Total histórico (sin cambios)
        new: newly || 0,              // Nuevos en el periodo
        attended: attendedCount,      // NUEVO: Atendidos en el periodo
        visits: countCompletedVisits(treatedPatients || []),
        active: activeCount           // Activos (últimos 90 días)
      }
    })
  } catch (err) {
    console.error('dashboard/patients error', err)
    return NextResponse.json({ error: 'Failed to fetch patients metrics' }, { status: 500 })
  }
}
