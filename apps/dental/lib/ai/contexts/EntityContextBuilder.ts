/**
 * The forms of the entry mode: what Lara asks for each record, in which order, and how it is saved.
 * Used by the browser and by the server, so both read each field the same way.
 */
import { z } from 'zod'
import type { Permission } from '@/lib/permissions/types'
import {
  campaignSchema,
  categorySchema,
  clinicFormSchema,
  expenseFormSchema,
  patientSchema,
  patientSourceSchema,
  platformSchema,
  serviceSchema,
  timeSettingsSchema,
  treatmentFormSchema,
  workspaceFormSchema,
} from '@/lib/schemas'
import { zAssetForm, zFixedCostForm, zSupplyForm } from '@/lib/zod'
import type { EntryContext } from '../types'

export type EntityType =
  | 'patient'
  | 'treatment'
  | 'service'
  | 'supply'
  | 'asset'
  | 'fixedCost'
  | 'expense'
  | 'campaign'
  | 'platform'
  | 'category'
  | 'workspace'
  | 'clinic'
  | 'timeSetting'
  | 'patientSource'

/** Lists of the clinic where the person picks by name */
export type RecordSource =
  | 'patients'
  | 'services'
  | 'platforms'
  | 'service_categories'
  | 'supply_categories'
  | 'asset_categories'
  | 'fixed_cost_categories'
  | 'expense_categories'

type Kind =
  | { kind: 'text' | 'phone' | 'email' }
  | { kind: 'date'; past?: true }
  /** People speak in pesos. The unit is the one the form saves */
  | { kind: 'money'; unit: 'cents' | 'pesos' }
  | { kind: 'number'; min: number; max: number; decimals?: true; step?: number }
  /** Fixed values of the app, each one with its translation */
  | { kind: 'choice'; options: readonly string[] }
  | { kind: 'record'; from: RecordSource }

export type EntryField = Kind & { name: string; required?: true }

const text = (name: string): EntryField => ({ name, kind: 'text' })
const need = (field: EntryField): EntryField => ({ ...field, required: true })
const date = (name: string, past?: true): EntryField => ({ name, kind: 'date', past })
const record = (name: string, from: RecordSource): EntryField => ({ name, kind: 'record', from })
const minutes = (name: string): EntryField => ({ name, kind: 'number', min: 1, max: 1440 })

interface EntryForm {
  fields: EntryField[]
  schema: z.ZodObject<z.ZodRawShape>
  /** What the person needs to save it */
  permission: Permission
}

const FORMS: Record<EntityType, EntryForm> = {
  patient: {
    permission: 'patients.create',
    schema: patientSchema,
    fields: [
      need(text('first_name')),
      need(text('last_name')),
      { name: 'phone', kind: 'phone' },
      { name: 'email', kind: 'email' },
      date('birth_date', true),
      { name: 'gender', kind: 'choice', options: ['female', 'male', 'other'] },
      text('address'),
      text('notes'),
    ],
  },
  treatment: {
    permission: 'treatments.create',
    schema: treatmentFormSchema,
    fields: [
      need(record('patient_id', 'patients')),
      need(record('service_id', 'services')),
      need(date('treatment_date')),
      minutes('minutes'),
      text('notes'),
    ],
  },
  service: {
    permission: 'services.create',
    schema: serviceSchema,
    fields: [
      need(text('name')),
      record('category', 'service_categories'),
      text('description'),
      need(minutes('est_minutes')),
      need({ name: 'base_price_cents', kind: 'money', unit: 'cents' }),
    ],
  },
  supply: {
    permission: 'supplies.create',
    schema: zSupplyForm,
    fields: [
      need(text('name')),
      need(record('category', 'supply_categories')),
      need(text('presentation')),
      need({ name: 'price_pesos', kind: 'money', unit: 'pesos' }),
      need({ name: 'portions', kind: 'number', min: 1, max: 1_000_000 }),
    ],
  },
  asset: {
    permission: 'assets.create',
    schema: zAssetForm,
    fields: [
      need(text('name')),
      record('category', 'asset_categories'),
      need({ name: 'purchase_price_pesos', kind: 'money', unit: 'pesos' }),
      need({ name: 'depreciation_months', kind: 'number', min: 12, max: 1200, step: 12 }),
      date('purchase_date', true),
    ],
  },
  fixedCost: {
    permission: 'fixed_costs.create',
    schema: zFixedCostForm,
    fields: [
      need(record('category', 'fixed_cost_categories')),
      need(text('concept')),
      need({ name: 'frequency', kind: 'choice', options: ['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly'] }),
      need({ name: 'amount_pesos', kind: 'money', unit: 'pesos' }),
    ],
  },
  expense: {
    permission: 'expenses.create',
    schema: expenseFormSchema,
    fields: [
      need(date('expense_date')),
      need(record('category', 'expense_categories')),
      need({ name: 'amount_cents', kind: 'money', unit: 'cents' }),
      text('description'),
      text('vendor'),
    ],
  },
  campaign: {
    permission: 'campaigns.create',
    // Dates and budget are not saved by the app, so they are not asked
    schema: campaignSchema.pick({ name: true, platform_id: true }),
    fields: [need(text('name')), need(record('platform_id', 'platforms'))],
  },
  platform: { permission: 'campaigns.create', schema: platformSchema, fields: [need(text('name'))] },
  category: {
    permission: 'settings.edit',
    schema: categorySchema,
    fields: [need(text('name')), need({ name: 'type', kind: 'choice', options: ['service', 'supply', 'expense'] })],
  },
  workspace: {
    permission: 'settings.edit',
    schema: workspaceFormSchema,
    fields: [need(text('name')), text('description')],
  },
  clinic: {
    permission: 'settings.edit',
    schema: clinicFormSchema,
    fields: [need(text('name')), need(text('address')), { name: 'phone', kind: 'phone' }, { name: 'email', kind: 'email' }],
  },
  timeSetting: {
    permission: 'settings.edit',
    schema: timeSettingsSchema,
    fields: [
      need({ name: 'work_days', kind: 'number', min: 1, max: 31 }),
      need({ name: 'hours_per_day', kind: 'number', min: 1, max: 24, decimals: true }),
      need({ name: 'real_pct', kind: 'number', min: 1, max: 100, decimals: true }),
    ],
  },
  patientSource: { permission: 'patients.create', schema: patientSourceSchema, fields: [need(text('name'))] },
}

export const isEntityType = (value: unknown): value is EntityType => typeof value === 'string' && value in FORMS

export const getEntityFields = (entityType: EntityType): EntryField[] => FORMS[entityType].fields

export const getEntityPermission = (entityType: EntityType): Permission => FORMS[entityType].permission

/** Fields whose name alone does not tell what goes in them */
const EXPLAINED = ['presentation', 'portions', 'concept', 'real_pct']

/** Which text of aiAssistant.entry.hints helps with a field. The model gets it too */
export function hintOf(field: EntryField): string {
  if (field.kind === 'choice' || EXPLAINED.includes(field.name)) return field.name
  if (field.kind === 'record') return field.from === 'patients' || field.from === 'services' ? 'record' : 'category'
  if (field.kind === 'number' && field.step) return 'months'
  return field.kind
}

/** Fields in the order they are asked */
export const getFieldOrder = (entityType: EntityType): string[] => getEntityFields(entityType).map((field) => field.name)

/** What the browser sends to the server with each answer */
export function buildEntityContext(
  entityType: EntityType,
  currentField?: string,
  collectedData?: Record<string, unknown>,
  locale = 'es'
): EntryContext {
  const schema = Object.fromEntries(
    getEntityFields(entityType).map(({ name, kind, required }) => [name, { type: kind, required: Boolean(required) }])
  )
  return { entityType, schema, currentField, collectedData, locale }
}

/** Last check with the schema of the form. The errors are names of fields */
export function validateEntityData(
  entityType: EntityType,
  data: Record<string, unknown>
): { valid: boolean; errors: string[] } {
  const result = FORMS[entityType].schema.safeParse(data)
  if (result.success) return { valid: true, errors: [] }
  return { valid: false, errors: Array.from(new Set(result.error.errors.map((issue) => String(issue.path[0] ?? '')))) }
}
