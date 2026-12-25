/**
 * Full clinic data for external AI tools.
 */

import { getConvexDocumentByLegacyId, listConvexDocumentsByWorkspace } from '@/lib/convex/server'
import { readClinicRows, toStoredRow, withoutCredentials } from '@/lib/snapshots'
import { readSharedRows } from './exporter'

type ExportRow = Record<string, unknown> & {
  id: string
  name?: string | null
  first_name?: string | null
  last_name?: string | null
  campaign_id?: string | null
  source_id?: string | null
  patient_id?: string | null
  service_id?: string | null
  category_id?: string | null
}

export type FullExportData = Record<string, ExportRow | ExportRow[] | null>

const CLINIC_TABLES = [
  'settings_time', 'clinic_google_calendar', 'categories', 'medications', 'custom_categories', 'patients', 'patient_sources', 'clinic_users', 'invitations', 'treatments', 'patient_credits',
  'services', 'supplies', 'expenses', 'fixed_costs', 'assets', 'marketing_campaigns',
  'marketing_campaign_channels', 'leads', 'inbox_conversations', 'public_booking_services',
  'public_bookings', 'booking_blocked_slots', 'email_notifications', 'sms_notifications',
  'whatsapp_templates', 'whatsapp_notifications', 'scheduled_reminders', 'push_subscriptions',
  'push_notifications', 'notification_retry_queue', 'action_logs', 'chat_sessions', 'prescriptions',
  'quotes', 'service_supplies', 'marketing_campaign_status_history', 'inbox_messages', 'chat_messages',
  'prescription_items', 'quote_items', 'ai_feedback',
]

// What a phone needs to receive notifications. Whoever has it can send them.
const DEVICE_KEY = /^((keys_)?(p256dh|auth)|auth_key|keys|subscription|endpoint)$/

/** The file is meant to be handed to someone else's AI: no credential leaves in it, at any depth. */
function withoutSecrets(table: string, row: ExportRow): ExportRow {
  const clean = withoutCredentials(row)
  if (table !== 'push_subscriptions') return clean
  return Object.fromEntries(Object.entries(clean).filter(([field]) => !DEVICE_KEY.test(field))) as ExportRow
}

const SORT: Record<string, [field: string, direction: 1 | -1]> = {
  patients: ['created_at', -1],
  treatments: ['treatment_date', -1],
  expenses: ['expense_date', -1],
  marketing_campaigns: ['created_at', -1],
  services: ['name', 1],
  supplies: ['name', 1],
  assets: ['name', 1],
  fixed_costs: ['concept', 1],
  patient_sources: ['name', 1],
  custom_categories: ['name', 1],
}

function nameById(rows: ExportRow[]) {
  return new Map<string | null | undefined, string | null>(rows.map((row) => [row.id, row.name ?? null]))
}

function fullName(row?: ExportRow) {
  if (!row) return null
  return `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.name || null
}

export async function loadFullClinicData(clinicId: string): Promise<FullExportData> {
  const document = await getConvexDocumentByLegacyId('clinics', clinicId)
  if (!document) throw new Error('Clinic not found in the data backend')
  const clinic: ExportRow = toStoredRow(document)

  const [rows, shared, roles] = await Promise.all([
    readClinicRows(clinicId, CLINIC_TABLES),
    readSharedRows(),
    clinic.workspace_id
      ? (listConvexDocumentsByWorkspace('custom_role_templates', String(clinic.workspace_id)) as Promise<ExportRow[]>)
      : [],
  ])
  const tables: Record<string, ExportRow[]> = {
    ...rows,
    categories: [...rows.categories, ...shared.categories],
    medications: [...rows.medications, ...shared.medications],
    custom_role_templates: roles.map(toStoredRow),
  }
  for (const [table, [field, direction]] of Object.entries(SORT)) {
    tables[table].sort((a, b) => String(a[field] ?? '').localeCompare(String(b[field] ?? '')) * direction)
  }

  const campaigns = nameById(tables.marketing_campaigns)
  const sources = nameById(tables.patient_sources)
  const services = nameById(tables.services)
  const customCategories = nameById(tables.custom_categories)
  const patients = new Map<string | null | undefined, ExportRow>(tables.patients.map((row) => [row.id, row]))

  tables.patients = tables.patients.map((row) => ({
    ...row,
    campaign_name: campaigns.get(row.campaign_id) ?? null,
    source_name: sources.get(row.source_id) ?? null,
  }))
  tables.treatments = tables.treatments.map((row) => ({
    ...row,
    service_name: services.get(row.service_id) ?? null,
    patient_name: fullName(patients.get(row.patient_id)),
  }))
  tables.services = tables.services.map((row) => ({
    ...row,
    category_name: customCategories.get(row.category_id) ?? null,
  }))

  const { settings_time: timeSettings, clinic_google_calendar: calendars, ...lists } = Object.fromEntries(
    Object.entries(tables).map(([table, list]) => [table, list.map((row) => withoutSecrets(table, row))])
  )
  return {
    clinic: withoutSecrets('clinics', clinic),
    settings_time: timeSettings[0] ?? null,
    clinic_google_calendar: calendars[0] ?? null,
    ...lists,
  }
}

export function countExportRecords(data: FullExportData): Record<string, number> {
  return Object.fromEntries(
    Object.entries(data).map(([table, value]) => [table, Array.isArray(value) ? value.length : value ? 1 : 0])
  )
}
