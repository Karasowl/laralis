/**
 * Catalog of the clinic data Lara may read.
 *
 * Only tables that carry clinic_id are listed: the loader forces the clinic filter,
 * so a table without that column cannot be scoped and must not be added here.
 */

import type { Permission } from '@/lib/permissions'

export type DataRow = Record<string, unknown>

export interface JoinSpec {
  /** Foreign key on this table */
  key: string
  /** Target table: one of the catalog, or the shared categories, only used as labels */
  table: DataTableName | 'categories'
  /** Output field -> field of the joined row */
  copy: Record<string, string>
}

export interface TableSpec {
  permission: Permission
  description: string
  /** Main columns. Documented to the model and valid even when no row has a value */
  fields: string[]
  joins?: JoinSpec[]
}

export const DATA_TABLE_NAMES = [
  'patients',
  'treatments',
  'services',
  'supplies',
  'expenses',
  'fixed_costs',
  'assets',
  'marketing_campaigns',
  'patient_sources',
  'leads',
  'public_bookings',
  'inbox_conversations',
  'quotes',
  'prescriptions',
  'settings_time',
] as const

export type DataTableName = (typeof DATA_TABLE_NAMES)[number]

const campaignJoin: JoinSpec = {
  key: 'campaign_id',
  table: 'marketing_campaigns',
  copy: { campaign_name: 'name' },
}

const patientNameJoin: JoinSpec = {
  key: 'patient_id',
  table: 'patients',
  copy: { patient_name: 'full_name' },
}

const platformJoin: JoinSpec = {
  key: 'platform_id',
  table: 'categories',
  copy: { platform_name: 'label' },
}

const serviceNameJoin: JoinSpec = {
  key: 'service_id',
  table: 'services',
  copy: { service_name: 'name' },
}

export const DATA_CATALOG: Record<DataTableName, TableSpec> = {
  patients: {
    permission: 'patients.view',
    description:
      'Patients. first_completed_date = day of their first completed treatment, the day the panel counts the patient as new, empty for who booked and never came; last_completed_date = last time they were attended; created_at = when the record was captured. Origin: acquisition_type is campaign, referral, organic or direct, with its detail in campaign_name, referred_by_name or platform_name. Empty means it was never recorded, NOT that the patient came directly.',
    fields: [
      'id', 'first_name', 'last_name', 'full_name', 'phone', 'email', 'birth_date', 'gender', 'city',
      'first_completed_date', 'last_completed_date', 'created_at', 'campaign_id', 'campaign_name', 'source_id',
      'source_name', 'platform_id', 'platform_name', 'referred_by_patient_id', 'referred_by_name',
      'acquisition_type', 'notes',
    ],
    joins: [
      campaignJoin,
      platformJoin,
      { key: 'source_id', table: 'patient_sources', copy: { source_name: 'name' } },
      { key: 'referred_by_patient_id', table: 'patients', copy: { referred_by_name: 'full_name' } },
    ],
  },
  treatments: {
    permission: 'treatments.view',
    description:
      'Treatments and appointments (past and future). income_cents = money received, already 0 for the ones that were refunded or not completed: sum it for the income of any period. pending_balance_cents = what the patient still owes. price_cents = price agreed. cost_cents and profit_cents use the cost saved the day it was done, and a refunded one has its cost as a loss. To count patients who actually came, use count_distinct patient_id with status=completed.',
    fields: [
      'id', 'patient_id', 'patient_name', 'patient_acquisition_type', 'patient_campaign_name', 'patient_platform_name',
      'patient_referred_by_name', 'patient_source_name', 'patient_first_completed_date', 'service_id',
      'service_name', 'treatment_date', 'treatment_time', 'minutes', 'status', 'price_cents', 'income_cents',
      'pending_balance_cents', 'cost_cents', 'profit_cents', 'is_paid', 'is_refunded', 'lead_id',
      'tooth_number', 'notes', 'created_at',
    ],
    joins: [
      {
        key: 'patient_id',
        table: 'patients',
        copy: {
          patient_name: 'full_name',
          patient_acquisition_type: 'acquisition_type',
          patient_campaign_name: 'campaign_name',
          patient_platform_name: 'platform_name',
          patient_referred_by_name: 'referred_by_name',
          patient_source_name: 'source_name',
          patient_first_completed_date: 'first_completed_date',
        },
      },
      serviceNameJoin,
    ],
  },
  services: {
    permission: 'services.view',
    description:
      'Service price catalog. price_cents = what the patient pays today, promotion included; original_price_cents = price before the promotion (discount_value is a percentage, or pesos when discount_type is fixed). total_cost_cents = fixed_cost_cents (time) + variable_cost_cents (supplies), at today\'s costs. markup_pct = profit over cost; margin_on_price_pct = profit over price.',
    fields: [
      'id', 'name', 'category', 'est_minutes', 'price_cents', 'original_price_cents', 'discount_type',
      'discount_value', 'discount_reason', 'fixed_cost_cents', 'variable_cost_cents', 'total_cost_cents',
      'profit_cents', 'markup_pct', 'margin_on_price_pct', 'description', 'created_at',
    ],
  },
  supplies: {
    permission: 'supplies.view',
    description: 'Supplies and stock. price_cents = price of one presentation, which has that many portions. stock_quantity and min_stock_alert are portions. stock_status is what the Supplies screen says: out, low, ok or uncounted. The 0 of an uncounted one does not mean that it ran out: nobody has written how much there is.',
    fields: [
      'id', 'name', 'category', 'presentation', 'price_cents', 'portions', 'stock_quantity', 'stock_status',
      'min_stock_alert', 'last_purchase_price_cents', 'last_purchase_date', 'created_at',
    ],
  },
  expenses: {
    permission: 'expenses.view',
    description:
      'Expenses. Marketing spend is linked through campaign_name. One expense may be shared among several campaigns, with its parts in campaign_shares and whatever is left without a campaign. A query that uses campaign_name or campaign_id brings one row for each part, with amount_cents of that part, so the amounts add up; to count expenses there, use count_distinct id.',
    fields: [
      'id', 'expense_date', 'category', 'subcategory', 'description', 'amount_cents', 'vendor',
      'is_recurring', 'is_paid', 'payment_method', 'campaign_id', 'campaign_name', 'campaign_shares',
      'notes', 'created_at',
    ],
    joins: [campaignJoin],
  },
  fixed_costs: {
    permission: 'fixed_costs.view',
    description: 'Monthly fixed costs.',
    fields: ['id', 'category', 'concept', 'amount_cents', 'is_active', 'created_at'],
  },
  assets: {
    permission: 'assets.view',
    description: 'Equipment. monthly_depreciation_cents adds up to the monthly fixed costs.',
    fields: [
      'id', 'name', 'category', 'purchase_price_cents', 'depreciation_months', 'monthly_depreciation_cents',
      'purchase_date', 'created_at',
    ],
  },
  marketing_campaigns: {
    permission: 'campaigns.view',
    description: 'Marketing campaigns, including archived ones.',
    fields: [
      'id', 'name', 'code', 'description', 'platform_id', 'platform_name', 'is_active', 'is_archived',
      'start_date', 'end_date', 'created_at',
    ],
    joins: [platformJoin],
  },
  patient_sources: {
    permission: 'patients.view',
    description: 'Catalog of patient sources (referral, social media, walk-in...).',
    fields: ['id', 'name', 'is_active', 'created_at'],
  },
  leads: {
    permission: 'leads.view',
    description:
      'Leads, including Click-to-WhatsApp ads. first_completed_date = day of their first completed treatment, the day the panel counts the lead as converted; status=converted only says that someone registered them as a patient, and they may have never come.',
    fields: [
      'id', 'full_name', 'phone', 'email', 'channel', 'status', 'campaign_id', 'campaign_name',
      'source_id', 'source_name', 'converted_patient_id', 'converted_at', 'last_contacted_at',
      'ad_headline', 'notes', 'created_at',
    ],
    joins: [
      campaignJoin,
      { key: 'source_id', table: 'patient_sources', copy: { source_name: 'name' } },
    ],
  },
  public_bookings: {
    permission: 'treatments.view',
    description: 'Bookings requested from the public booking page.',
    fields: [
      'id', 'patient_name', 'patient_phone', 'service_id', 'service_name', 'requested_date',
      'requested_time', 'status', 'utm_source', 'utm_medium', 'utm_campaign', 'created_at',
    ],
    joins: [serviceNameJoin],
  },
  inbox_conversations: {
    permission: 'inbox.view',
    description: 'WhatsApp inbox conversations (headers, not messages).',
    fields: [
      'id', 'contact_name', 'contact_address', 'channel', 'status', 'campaign_id', 'campaign_name',
      'lead_id', 'patient_id', 'last_message_at', 'unread_count', 'created_at',
    ],
    joins: [campaignJoin],
  },
  quotes: {
    permission: 'quotes.view',
    description: 'Quotes given to patients.',
    fields: [
      'id', 'quote_number', 'patient_id', 'patient_name', 'quote_date', 'valid_until', 'status',
      'subtotal_cents', 'discount_cents', 'tax_cents', 'total_cents', 'created_at',
    ],
    joins: [patientNameJoin],
  },
  prescriptions: {
    permission: 'prescriptions.view',
    description:
      'Prescriptions issued. valid_until is the last day one is valid, and some have none. Nothing changes the saved status when that day passes: one with status=active and valid_until before today is Expired on the screens, so call it expired. The active ones are the rest with status=active, also those without valid_until.',
    fields: [
      'id', 'prescription_number', 'patient_id', 'patient_name', 'prescription_date', 'valid_until', 'diagnosis',
      'status', 'prescriber_name', 'created_at',
    ],
    joins: [patientNameJoin],
  },
  settings_time: {
    permission: 'settings.view',
    description: 'Work schedule and productivity settings.',
    fields: ['id', 'work_days', 'hours_per_day', 'real_pct', 'monthly_goal_cents', 'updated_at'],
  },
}

/** Never sent to the model: credentials, device data and bulky internal blobs */
const HIDDEN_FIELD = /token|secret|password|^ip_address$|^user_agent$|^metadata$|^snapshot_costs$|^clinic_id$/i

export function isHiddenField(field: string): boolean {
  return HIDDEN_FIELD.test(field)
}
