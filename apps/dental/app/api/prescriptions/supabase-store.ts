import { supabaseAdmin } from '@/lib/supabaseAdmin'
import type { NewPrescription } from './convex-store'
import { inOrder, matchesFilters, type PrescriptionFilters, type Row } from './prescription-rules'
import type { PrescriptionChanges, PrescriptionItemFields } from './request-body'

/** The old database, with the same functions as convex-store. Its number comes from a trigger */

const NOT_FOUND = 'PGRST116'
const LIST_COLUMNS = `
  *,
  patient:patients(id, first_name, last_name, email, phone),
  items:prescription_items(*)
`
const DETAIL_COLUMNS = `
  *,
  patient:patients(id, first_name, last_name, email, phone, birth_date, address),
  treatment:treatments(id, treatment_date, service:services(id, name)),
  items:prescription_items(*, medication:medications(*))
`

const withItemsInOrder = (row: Row): Row => ({ ...row, items: inOrder(row.items ?? []) })

const itemRows = (prescriptionId: string, items: PrescriptionItemFields[]) =>
  items.map((item, index) => ({ prescription_id: prescriptionId, ...item, sort_order: index }))

export async function findClinicRow(table: string, id: string, clinicId: string): Promise<Row | null> {
  const { data } = await supabaseAdmin.from(table).select('*').eq('id', id).eq('clinic_id', clinicId).maybeSingle()
  return data
}

export async function listPrescriptions(clinicId: string, filters: PrescriptionFilters): Promise<Row[]> {
  let query = supabaseAdmin
    .from('prescriptions')
    .select(LIST_COLUMNS)
    .eq('clinic_id', clinicId)
    .order('prescription_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (filters.patientId) query = query.eq('patient_id', filters.patientId)
  if (filters.treatmentId) query = query.eq('treatment_id', filters.treatmentId)
  if (filters.startDate) query = query.gte('prescription_date', filters.startDate)
  if (filters.endDate) query = query.lte('prescription_date', filters.endDate)

  const { data, error } = await query
  if (error) throw error
  // The state that people see also depends on the day
  return (data as Row[]).filter((row) => matchesFilters(row, { status: filters.status })).map(withItemsInOrder)
}

export async function getPrescription(id: string, clinicId: string): Promise<Row | null> {
  const { data, error } = await supabaseAdmin
    .from('prescriptions')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .eq('clinic_id', clinicId)
    .single()

  if (error?.code === NOT_FOUND) return null
  if (error) throw error
  return withItemsInOrder(data as Row)
}

export async function createPrescription(fields: NewPrescription, items: PrescriptionItemFields[]): Promise<Row> {
  const { data: prescription, error } = await supabaseAdmin
    .from('prescriptions')
    .insert({ status: 'active', ...fields })
    .select()
    .single()
  if (error) throw error

  const { data: savedItems, error: itemsError } = await supabaseAdmin
    .from('prescription_items')
    .insert(itemRows(prescription.id, items))
    .select()
  if (itemsError) {
    await supabaseAdmin.from('prescriptions').delete().eq('id', prescription.id)
    throw itemsError
  }
  return withItemsInOrder({ ...prescription, items: savedItems })
}

export async function updatePrescription(id: string, changes: PrescriptionChanges, items?: PrescriptionItemFields[]) {
  if (Object.keys(changes).length > 0) {
    const { error } = await supabaseAdmin.from('prescriptions').update(changes).eq('id', id)
    if (error) throw error
  }
  if (!items) return

  const { data: savedItems, error } = await supabaseAdmin.from('prescription_items').insert(itemRows(id, items)).select()
  if (error) throw error

  const { error: removeError } = await supabaseAdmin
    .from('prescription_items')
    .delete()
    .eq('prescription_id', id)
    .not('id', 'in', `(${savedItems.map((item: Row) => item.id).join(',')})`)
  if (removeError) throw removeError
}

export async function getClinic(clinicId: string): Promise<Row | null> {
  const { data } = await supabaseAdmin.from('clinics').select('*').eq('id', clinicId).maybeSingle()
  return data
}

export async function markPdfGenerated(id: string) {
  const { error } = await supabaseAdmin
    .from('prescriptions')
    .update({ pdf_generated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}
