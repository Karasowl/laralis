/**
 * Full clinic data for external AI tools.
 */

import { ClinicReader, withoutSecrets, type ExportRow } from './clinic-reader'

export type FullExportData = Record<string, ExportRow | ExportRow[] | null>

const CLINIC_TABLES = [
  'custom_categories', 'patients', 'patient_sources', 'clinic_users', 'invitations', 'treatments',
  'services', 'supplies', 'expenses', 'fixed_costs', 'assets', 'marketing_campaigns',
  'marketing_campaign_channels', 'leads', 'inbox_conversations', 'public_booking_services',
  'public_bookings', 'booking_blocked_slots', 'email_notifications', 'sms_notifications',
  'whatsapp_templates', 'whatsapp_notifications', 'scheduled_reminders', 'push_subscriptions',
  'push_notifications', 'notification_retry_queue', 'action_logs', 'chat_sessions', 'prescriptions',
  'quotes',
] as const

// [table, foreign key, parent]
const CHILD_TABLES = [
  ['service_supplies', 'service_id', 'services'],
  ['marketing_campaign_status_history', 'campaign_id', 'marketing_campaigns'],
  ['inbox_messages', 'conversation_id', 'inbox_conversations'],
  ['chat_messages', 'session_id', 'chat_sessions'],
  ['prescription_items', 'prescription_id', 'prescriptions'],
  ['quote_items', 'quote_id', 'quotes'],
] as const

const SORT: Partial<Record<(typeof CLINIC_TABLES)[number], [field: string, direction: 1 | -1]>> = {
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
  return new Map(rows.map((row) => [row.id, row.name ?? null]))
}

function fullName(row?: ExportRow) {
  if (!row) return null
  return `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.name || null
}

export async function loadFullClinicData(
  clinicId: string,
  reader = new ClinicReader(clinicId)
): Promise<{ data: FullExportData; warnings: string[] }> {
  const clinic = await reader.clinic()
  if (!clinic) throw new Error('Clinic not found in the data backend')

  const entries = await Promise.all(
    CLINIC_TABLES.map(async (table) => {
      const rows = await reader.byClinic(table)
      const sort = SORT[table]
      if (sort) {
        const [field, direction] = sort
        rows.sort((a, b) => String(a[field] ?? '').localeCompare(String(b[field] ?? '')) * direction)
      }
      return [table, rows] as const
    })
  )
  const tables = Object.fromEntries(entries) as Record<string, ExportRow[]>

  const [timeSettings, calendar, categories, medications, roleTemplates, children] = await Promise.all([
    reader.byClinic('settings_time'),
    reader.byClinic('clinic_google_calendar'),
    reader.byClinicOrShared('categories'),
    reader.byClinicOrShared('medications'),
    reader.byWorkspace('custom_role_templates', clinic.workspace_id),
    Promise.all(
      CHILD_TABLES.map(async ([table, key, parent]) => [table, await reader.byParent(table, key, tables[parent])] as const)
    ),
  ])
  for (const [table, rows] of children) tables[table] = rows
  tables.ai_feedback = await reader.byParent('ai_feedback', 'message_id', tables.chat_messages)

  const campaigns = nameById(tables.marketing_campaigns)
  const sources = nameById(tables.patient_sources)
  const services = nameById(tables.services)
  const customCategories = nameById(tables.custom_categories)
  const patients = new Map(tables.patients.map((row) => [row.id, row]))

  tables.patients = tables.patients.map((row) => ({
    ...row,
    campaign_name: campaigns.get(row.campaign_id ?? undefined) ?? null,
    source_name: sources.get(row.source_id ?? undefined) ?? null,
  }))
  tables.treatments = tables.treatments.map((row) => ({
    ...row,
    service_name: services.get(row.service_id ?? undefined) ?? null,
    patient_name: fullName(patients.get(row.patient_id ?? undefined)),
  }))
  tables.services = tables.services.map((row) => ({
    ...row,
    category_name: customCategories.get(row.category_id ?? undefined) ?? null,
  }))

  const data: FullExportData = {
    clinic: withoutSecrets(clinic),
    settings_time: timeSettings[0] ?? null,
    clinic_google_calendar: calendar[0] ? withoutSecrets(calendar[0]) : null,
    categories,
    medications,
    custom_role_templates: roleTemplates,
  }
  for (const [table, rows] of Object.entries(tables)) data[table] = rows.map(withoutSecrets)

  return { data, warnings: reader.warnings }
}

export function countExportRecords(data: FullExportData): Record<string, number> {
  return Object.fromEntries(
    Object.entries(data).map(([table, value]) => [table, Array.isArray(value) ? value.length : value ? 1 : 0])
  )
}
