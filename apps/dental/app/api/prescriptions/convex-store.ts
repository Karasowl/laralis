import { getClinicToday } from '@/lib/calendar/clinic-time'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { listClinicMedications } from '../medications/catalog'
import {
  currentItems,
  isListed,
  isNumberTakenFirst,
  nextPrescriptionNumber,
  patientContact,
  pick,
  rowId,
  withoutMetadata,
  type Row,
} from './prescription-rules'
import type { PrescriptionChanges, PrescriptionFields, PrescriptionItemFields } from './request-body'

export interface PrescriptionFilters {
  patientId: string | null
  treatmentId: string | null
  status: string | null
  startDate: string | null
  endDate: string | null
}

export type NewPrescription = PrescriptionFields & { id: string; clinic_id: string; created_by: string }

/** The dates come only when the same form is sent again */
type SavedChanges = PrescriptionChanges & { created_at?: string; updated_at?: string }

const NUMBER_ATTEMPTS = 20

/** No request takes this long, so nobody is still saving what is older */
const LONGEST_SAVE_MS = 10 * 60 * 1000

/** Convex does not know about clinics: a row of another one counts as not found */
export async function findClinicRow(table: string, id: string, clinicId: string): Promise<Row | null> {
  const row = (await getConvexDocumentByLegacyId(table, id)) as Row | null
  return row && String(row.clinic_id) === clinicId ? row : null
}

// The medicines have no clinic of their own, they belong to the prescription they point to
const listAllItems = () => listConvexTable('prescription_items', 10000) as Promise<Row[]>

export async function listPrescriptions(clinicId: string, filters: PrescriptionFilters): Promise<Row[]> {
  const [prescriptions, patients, allItems] = await Promise.all([
    listConvexDocumentsByClinic('prescriptions', clinicId, 10000) as Promise<Row[]>,
    listConvexDocumentsByClinic('patients', clinicId, 10000) as Promise<Row[]>,
    listAllItems(),
  ])

  const patientsById = new Map(patients.map((patient) => [rowId(patient), patient]))
  const itemsByPrescription = new Map<string, Row[]>()
  for (const item of allItems) {
    const key = String(item.prescription_id)
    itemsByPrescription.set(key, [...(itemsByPrescription.get(key) ?? []), withoutMetadata(item)])
  }

  return prescriptions
    .filter((row) => {
      const date = String(row.prescription_date ?? '')
      if (filters.patientId && String(row.patient_id) !== filters.patientId) return false
      if (filters.treatmentId && String(row.treatment_id) !== filters.treatmentId) return false
      if (filters.status && row.status !== filters.status) return false
      if (filters.startDate && date < filters.startDate) return false
      if (filters.endDate && date > filters.endDate) return false
      return true
    })
    // The last one written goes first, also among those of the same day
    .sort(
      (a, b) =>
        String(b.prescription_date ?? '').localeCompare(String(a.prescription_date ?? '')) ||
        String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
    )
    .map((row) => ({
      ...withoutMetadata(row),
      patient: patientContact(patientsById.get(String(row.patient_id))),
      items: currentItems(row, itemsByPrescription.get(rowId(row)) ?? []),
    }))
}

/** One prescription with everything it points to, or null when it is not of the clinic */
export async function getPrescription(id: string, clinicId: string): Promise<Row | null> {
  const prescription = await findClinicRow('prescriptions', id, clinicId)
  if (!prescription) return null

  const [patient, treatment, allItems, medications] = await Promise.all([
    prescription.patient_id ? findClinicRow('patients', String(prescription.patient_id), clinicId) : null,
    prescription.treatment_id ? findClinicRow('treatments', String(prescription.treatment_id), clinicId) : null,
    listAllItems(),
    listClinicMedications(clinicId),
  ])
  const service = treatment?.service_id ? await findClinicRow('services', String(treatment.service_id), clinicId) : null
  const medicationsById = new Map(medications.map((medication) => [rowId(medication), medication]))

  return {
    ...withoutMetadata(prescription),
    patient: patient && { ...patientContact(patient), ...pick(patient, ['birth_date', 'address']) },
    treatment: treatment && { ...pick(treatment, ['id', 'treatment_date']), service: pick(service, ['id', 'name']) },
    items: currentItems(prescription, allItems).map((item) => ({
      ...withoutMetadata(item),
      medication: medicationsById.get(String(item.medication_id)) ?? null,
    })),
  }
}

/** Every save writes medicines of its own, so taking them back never touches the ones of another */
async function insertItems(prescriptionId: string, items: PrescriptionItemFields[]): Promise<Row[]> {
  const createdAt = new Date().toISOString()
  const rows = items.map((item, index) => ({
    id: crypto.randomUUID(),
    prescription_id: prescriptionId,
    ...item,
    sort_order: index,
    created_at: createdAt,
  }))

  try {
    await Promise.all(rows.map((row) => upsertConvexDocumentByLegacyId('prescription_items', row.id, row)))
  } catch (error) {
    await deleteItems(rows)
    throw error
  }
  return rows
}

/** What can not be removed is in no list, so nobody sees it */
async function deleteItems(rows: Row[]) {
  await Promise.allSettled(rows.map((row) => deleteConvexDocumentByLegacyId('prescription_items', rowId(row))))
}

/** Saves it with the next number. When somebody saved the same number first, this one takes another */
async function insertWithNextNumber(prescription: Row): Promise<Row> {
  const { id, clinic_id: clinicId } = prescription
  const year = getClinicToday().slice(0, 4)
  let rows = (await listConvexDocumentsByClinic('prescriptions', clinicId, 10000)) as Row[]

  for (let attempt = 0; attempt < NUMBER_ATTEMPTS; attempt += 1) {
    // The same form may have been sent twice at once: its own number is not somebody else's
    const others = rows.filter((row) => rowId(row) !== id)
    const numbered = { ...prescription, prescription_number: nextPrescriptionNumber(others, year) }
    await upsertConvexDocumentByLegacyId('prescriptions', id, numbered)
    rows = (await listConvexDocumentsByClinic('prescriptions', clinicId, 10000)) as Row[]
    if (!isNumberTakenFirst(rows, id)) return numbered
    // Out and in again: who comes first is decided by when each row was saved
    await deleteConvexDocumentByLegacyId('prescriptions', id)
  }
  throw new Error('Could not get a prescription number of its own')
}

export async function createPrescription(fields: NewPrescription, items: PrescriptionItemFields[]): Promise<Row> {
  const now = new Date().toISOString()
  const prescription = {
    status: 'active',
    ...fields,
    pdf_generated_at: null,
    pdf_url: null,
    created_at: now,
    updated_at: now,
  }

  // The medicines go first: a prescription that can be seen always has them
  const savedItems = await insertItems(prescription.id, items)
  try {
    return { ...(await insertWithNextNumber({ ...prescription, item_ids: savedItems.map(rowId) })), items: savedItems }
  } catch (error) {
    await takeBack(prescription, savedItems)
    throw error
  }
}

/** Another try of the same form may have saved the prescription meanwhile, and that one stays */
async function takeBack({ id, clinic_id: clinicId }: NewPrescription, savedItems: Row[]) {
  try {
    const saved = await findClinicRow('prescriptions', id, clinicId)
    if (saved && isListed(saved, savedItems[0])) await deleteConvexDocumentByLegacyId('prescriptions', id)
    await deleteItems(savedItems)
  } catch (error) {
    // It stays whole, and sending the form again finds it
    console.error('[Prescriptions] Could not take back what was saved:', error)
  }
}

/** The new list starts to count with the rest of the change, all in one write */
export async function updatePrescription(id: string, changes: SavedChanges, items?: PrescriptionItemFields[]) {
  const patch = { updated_at: new Date().toISOString(), ...changes }
  if (!items) {
    await patchConvexDocumentByLegacyId('prescriptions', id, patch)
    return
  }

  const [before, itemsBefore] = await Promise.all([
    getConvexDocumentByLegacyId('prescriptions', id) as Promise<Row | null>,
    listAllItems(),
  ])
  const savedItems = await insertItems(id, items)
  try {
    await patchConvexDocumentByLegacyId('prescriptions', id, { ...patch, item_ids: savedItems.map(rowId) })
  } catch (error) {
    // It may be in, and only its answer got lost. Then these are its medicines
    const saved = (await getConvexDocumentByLegacyId('prescriptions', id)) as Row | null
    if (!saved || !isListed(saved, savedItems[0])) {
      await deleteItems(savedItems)
      throw error
    }
  }

  // Somebody else may be saving a list of their own right now, and that one is not touched
  const isLeftOver = (item: Row) =>
    isListed(before ?? {}, item) || Date.now() - Date.parse(item.created_at) > LONGEST_SAVE_MS
  await deleteItems(itemsBefore.filter((item) => String(item.prescription_id) === id && isLeftOver(item)))
}

export const getClinic = (clinicId: string) =>
  getConvexDocumentByLegacyId('clinics', clinicId) as Promise<Row | null>

export async function markPdfGenerated(id: string) {
  await patchConvexDocumentByLegacyId('prescriptions', id, { pdf_generated_at: new Date().toISOString() })
}
