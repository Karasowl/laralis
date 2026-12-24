import { getClinicToday } from '@/lib/calendar/clinic-time'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'

type Row = Record<string, any>

const toDay = (date: unknown): string | null => (typeof date === 'string' && date.slice(0, 10)) || null

/** The form of a new patient proposes this day by itself */
function getRegistrationDay({ created_at }: Row): string | null {
  const time = Date.parse(created_at)
  return Number.isNaN(time) ? null : getClinicToday(new Date(time))
}

/**
 * The first visit is the day of the first completed treatment, or an earlier one that somebody wrote.
 * `leftDay` is the day of a treatment that is not there anymore. The first visit came from it when it
 * is that same day, unless it is the one that was written, which stays as the day they arrived.
 */
export function pickFirstVisit(patient: Row, completedDays: string[], leftDay?: string | null): string | null {
  const current = toDay(patient.first_visit_date)
  const arrival = toDay(patient.acquisition_date)
  const isOrphan = current !== null && current === leftDay && current !== (arrival ?? getRegistrationDay(patient))
  // The treatment had moved it to before they arrived. Who asked for an appointment on the public
  // page arrived that day without coming, and their treatments are always after it
  const written = isOrphan ? (arrival !== null && arrival > current ? arrival : null) : current
  return [...completedDays, ...(written ? [written] : [])].sort()[0] ?? null
}

async function updateFirstVisit(clinicId: string, patientId: string, leftDay: string | null) {
  const [patient, treatments] = (await Promise.all([
    getConvexDocumentByLegacyId('patients', patientId),
    listConvexDocumentsByClinic('treatments', clinicId),
  ])) as [Row | null, Row[]]
  if (!patient) return

  const completedDays = treatments
    .filter((row) => row.patient_id === patientId && row.status === 'completed' && row.treatment_date)
    .map((row) => String(row.treatment_date).slice(0, 10))
  const firstVisit = pickFirstVisit(patient, completedDays, leftDay)
  if (firstVisit === toDay(patient.first_visit_date)) return
  await patchConvexDocumentByLegacyId('patients', patientId, {
    first_visit_date: firstVisit,
    updated_at: new Date().toISOString(),
  })
}

/** Call it after a treatment was changed or, without `after`, deleted. It may have moved to another patient */
export async function followFirstVisit(clinicId: string, before: Row, after: Row | null) {
  const isSame = after && ['status', 'treatment_date', 'patient_id'].every((field) => after[field] === before[field])
  if (isSame) return

  const leftDays = new Map<string, string | null>()
  if (after?.status === 'completed') leftDays.set(after.patient_id, null)
  if (before.status === 'completed') leftDays.set(before.patient_id, before.treatment_date?.slice(0, 10) ?? null)
  for (const [patientId, leftDay] of Array.from(leftDays)) await updateFirstVisit(clinicId, patientId, leftDay)
}
