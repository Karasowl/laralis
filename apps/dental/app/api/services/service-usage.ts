import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import type { ImportedRecord } from './clinic-costs'
import { byId } from './service-store'

const LISTED_PATIENTS = 3

async function readUsage(clinicId: string, serviceId: string) {
  if (shouldUseConvexOnlyWritePath('services')) {
    const [treatments, bookings] = (await Promise.all([
      listConvexDocumentsByClinic('treatments', clinicId),
      listConvexDocumentsByClinic('public_bookings', clinicId),
    ])) as ImportedRecord[][]
    return {
      treatments: treatments.filter((row) => String(row.service_id ?? row.serviceId) === serviceId),
      pendingBookings: bookings.filter((row) => String(row.service_id) === serviceId && row.status === 'pending').length,
    }
  }

  // Postgres keeps its own references, so only the treatments need an explanation here
  const { data, error } = await supabaseAdmin
    .from('treatments')
    .select('id, patient_id')
    .eq('clinic_id', clinicId)
    .eq('service_id', serviceId)
  if (error) throw new Error(error.message)
  return { treatments: (data || []) as ImportedRecord[], pendingBookings: 0 }
}

async function readPatientNames(clinicId: string, treatments: ImportedRecord[]): Promise<string[]> {
  const ids = Array.from(new Set(treatments.map((row) => row.patient_id).filter(Boolean).map(String)))
  if (ids.length === 0) return []

  let patients: ImportedRecord[]
  if (shouldUseConvexOnlyWritePath('services')) {
    patients = (await listConvexDocumentsByClinic('patients', clinicId)) as ImportedRecord[]
  } else {
    const { data } = await supabaseAdmin.from('patients').select('id, first_name, last_name').eq('clinic_id', clinicId).in('id', ids)
    patients = (data || []) as ImportedRecord[]
  }
  const patientsById = byId(patients)
  return ids
    .map((id) => patientsById.get(id))
    .map((patient) => `${patient?.first_name ?? ''} ${patient?.last_name ?? ''}`.trim())
    .filter(Boolean)
}

/** Why a service cannot be deleted, or null when nothing uses it. Fails when it cannot find out. */
export async function describeServiceUsage(
  t: (key: string, values?: Record<string, string | number>) => string,
  clinicId: string,
  serviceId: string
): Promise<string | null> {
  const { treatments, pendingBookings } = await readUsage(clinicId, serviceId)
  if (treatments.length === 0) {
    return pendingBookings > 0 ? t('services.errors.in_use_bookings', { count: pendingBookings }) : null
  }

  const inUse = t('services.errors.in_use', { count: treatments.length })
  const patients = await readPatientNames(clinicId, treatments)
  if (patients.length === 0) return inUse
  const names = patients.slice(0, LISTED_PATIENTS).join(', ')
  const others = patients.length - LISTED_PATIENTS
  return `${inUse} ${others > 0 ? t('services.errors.in_use_patients_more', { names, count: others }) : t('services.errors.in_use_patients', { names })}`
}
