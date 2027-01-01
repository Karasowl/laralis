import { z } from 'zod';
import { isPastDay } from '@/lib/patients/past-day';
import { isBirthDate } from '@/lib/patients/patient-fields';
import { getLocalDateISO } from '@/lib/utils';

// Validation schema for Organization
export const zOrganization = z.object({
  id: z.string().uuid(),
  name: z.string().min(1, 'Name is required'),
  created_at: z.string().optional(),
});

export type ZOrganization = z.infer<typeof zOrganization>;

// Validation schema for Clinic
export const zClinic = z.object({
  id: z.string().uuid(),
  org_id: z.string().uuid(),
  name: z.string().min(1, 'Name is required'),
  created_at: z.string().optional(),
});

export type ZClinic = z.infer<typeof zClinic>;

// Same message when a field is missing and when it holds something else
const required = (message: string) => ({ required_error: message, invalid_type_error: message });

// A longer name takes the whole screen of a phone
const MAX_NAME = 200;

/** February 31 is written like a day, but it is not in the calendar. */
export const isRealDay = (day: string): boolean => {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
};

// Validation schema for FixedCost. The messages are translation keys.
export const zFixedCost = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  category: z.string(required('fixedCosts.validation.category')).trim().min(1, 'fixedCosts.validation.category'),
  concept: z
    .string(required('fixedCosts.validation.concept'))
    .trim()
    .min(1, 'fixedCosts.validation.concept')
    .max(MAX_NAME, 'fixedCosts.validation.concept_long'),
  amount_cents: z
    .number(required('fixedCosts.validation.amount'))
    .int('fixedCosts.validation.amount')
    .nonnegative('fixedCosts.validation.amount')
    .max(Number.MAX_SAFE_INTEGER, 'fixedCosts.validation.amount_max'),
  created_at: z.string().optional(),
});

export type ZFixedCost = z.infer<typeof zFixedCost>;

// Validation schema for SettingsTime. The messages are translation keys.
export const zSettingsTime = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  work_days: z
    .number(required('time.validation.missing'))
    .int('time.validation.days_range')
    .min(1, 'time.validation.days_range')
    .max(31, 'time.validation.days_range'),
  hours_per_day: z
    .number(required('time.validation.missing'))
    .min(1, 'time.validation.hours_range')
    .max(24, 'time.validation.hours_range'),
  // With 0% there are no minutes left to share the fixed costs
  real_pct: z
    .number(required('time.validation.missing'))
    .gt(0, 'time.validation.pct_range')
    .max(100, 'time.validation.pct_range'),
  monthly_profit_goal_cents: z.number().int().positive().safe().nullable().optional(),
  monthly_goal_cents: z.number().int().positive().safe().nullable().optional(),
  updated_at: z.string().optional(),
});

export type ZSettingsTime = z.infer<typeof zSettingsTime>;

// Columns that were INTEGER in the imported data
const MAX_WHOLE_NUMBER = 2_147_483_647;

// Portions in stock and the minimum that triggers the notice
const supplyCount = (schema: z.ZodNumber) =>
  schema
    .int('supplies.errors.stock')
    .nonnegative('supplies.errors.stock')
    .max(MAX_WHOLE_NUMBER, 'supplies.errors.number_high');

// Validation schema for Supply. The messages are translation keys.
export const zSupply = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  name: z
    .string(required('supplies.errors.name'))
    .trim()
    .min(1, 'supplies.errors.name')
    .max(200, 'supplies.errors.name_long'),
  // Free text because each clinic has its own categories
  category: z.string(required('supplies.errors.category')).trim().min(1, 'supplies.errors.category'),
  presentation: z
    .string(required('supplies.errors.presentation'))
    .trim()
    .min(1, 'supplies.errors.presentation')
    .max(200, 'supplies.errors.presentation_long'),
  price_cents: z
    .number(required('supplies.errors.price'))
    .int('supplies.errors.price')
    .nonnegative('supplies.errors.price')
    .max(Number.MAX_SAFE_INTEGER, 'supplies.errors.price_high'),
  portions: z
    .number(required('supplies.errors.portions'))
    .int('supplies.errors.portions_whole')
    .positive('supplies.errors.portions')
    .max(MAX_WHOLE_NUMBER, 'supplies.errors.number_high'),
  stock_quantity: supplyCount(z.number(required('supplies.errors.stock'))).optional(),
  min_stock_alert: supplyCount(z.number(required('supplies.errors.stock'))).optional(),
  cost_per_portion_cents: z.number().int().nonnegative().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

export type ZSupply = z.infer<typeof zSupply>;

// Validation schema for Service
export const zService = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  name: z.string().min(1, 'Name is required'),
  est_minutes: z.number().int().positive('Estimated minutes must be positive'),
  category: z.string().optional(),
  description: z.string().nullable().optional(),
  base_price_cents: z.number().int().nonnegative().optional(),
  margin_pct: z.number().nonnegative().optional(),
  created_at: z.string().optional(),
});

export type ZService = z.infer<typeof zService>;

// Validation schema for ServiceSupply
export const zServiceSupply = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  service_id: z.string().uuid(),
  supply_id: z.string().uuid(),
  qty: z.number().nonnegative('Quantity must be non-negative'),
  created_at: z.string().optional(),
});

export type ZServiceSupply = z.infer<typeof zServiceSupply>;

// A number field keeps what the person typed and it is converted here
const typedNumber = (message: string) => z.coerce.number({ invalid_type_error: message });

// Form schemas for client-side (may differ slightly for UX). The messages are translation keys.
export const zFixedCostForm = z.object({
  category: z.string().trim().min(1, 'fixedCosts.validation.category'),
  concept: zFixedCost.shape.concept,
  frequency: z.enum(['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly']).default('monthly'),
  amount_pesos: typedNumber('fixedCosts.validation.amount')
    .min(0.01, 'fixedCosts.validation.amount')
    .refine((v) => Math.round(v * 100) <= Number.MAX_SAFE_INTEGER, {
      message: 'fixedCosts.validation.amount_max',
    })
    .transform((pesos) => Math.round(pesos * 100)), // to cents
});

// Same texts and limits as zSupply. Every number arrives as text from its input.
export const zSupplyForm = z.object({
  name: zSupply.shape.name,
  category: zSupply.shape.category,
  presentation: zSupply.shape.presentation,
  price_pesos: z
    .coerce
    .number(required('supplies.errors.price'))
    .min(0.01, 'supplies.errors.price')
    .refine((v) => Math.round(v * 100) <= Number.MAX_SAFE_INTEGER, {
      message: 'supplies.errors.price_high',
    }),
  portions: z
    .coerce
    .number(required('supplies.errors.portions'))
    .int('supplies.errors.portions_whole')
    .min(1, 'supplies.errors.portions')
    .max(MAX_WHOLE_NUMBER, 'supplies.errors.number_high'),
  // Inventory fields. An empty stock is one that nobody counted, not a zero
  stock_quantity: z.preprocess(
    (value) => (value === '' ? undefined : value),
    supplyCount(z.coerce.number(required('supplies.errors.stock'))).optional()
  ),
  min_stock_alert: supplyCount(z.coerce.number(required('supplies.errors.stock'))).optional(),
});

export const zServiceForm = z.object({
  name: z.string().min(1, 'Name is required'),
  est_minutes: z.coerce.number().int().positive('Duration must be greater than 0')
});

export const zServiceSupplyForm = z.object({
  service_id: z.string().uuid(),
  supply_id: z.string().uuid(),
  qty: z.coerce.number().nonnegative('Quantity must be non-negative')
});

// Time screen. The messages are translation keys.
export const zSettingsTimeForm = z.object({
  work_days: typedNumber('time.validation.must_be_number')
    .int('time.validation.whole_days')
    .min(1, 'time.validation.min_days')
    .max(31, 'time.validation.max_days'),
  hours_per_day: typedNumber('time.validation.must_be_number')
    .min(1, 'time.validation.min_hours')
    .max(16, 'time.validation.max_hours'),
  real_pct: typedNumber('time.validation.must_be_number')
    .min(10, 'time.validation.min_pct')
    .max(100, 'time.validation.max_pct'),
  monthly_goal_pesos: typedNumber('time.validation.must_be_number')
    .min(0, 'time.validation.min_goal')
    .refine((pesos) => Math.round(pesos * 100) <= Number.MAX_SAFE_INTEGER, {
      message: 'time.validation.max_goal',
    }),
});

// Validation schema for Asset (server-side). The messages are translation keys.
export const zAsset = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  name: z
    .string(required('assets.validation.name'))
    .trim()
    .min(1, 'assets.validation.name')
    .max(MAX_NAME, 'assets.validation.name_long'),
  category: z.string(required('validation.invalid')).optional(),
  purchase_price_cents: z
    .number(required('assets.validation.price'))
    .int('assets.validation.price')
    .nonnegative('assets.validation.price')
    .max(Number.MAX_SAFE_INTEGER, 'assets.validation.price_max'),
  depreciation_months: z
    .number(required('assets.validation.months'))
    .int('assets.validation.months')
    .positive('assets.validation.months')
    .refine((value) => value % 12 === 0, { message: 'assets.validation.months_years' }),
  purchase_date: z
    .string(required('validation.invalid'))
    .refine((value) => isRealDay(value.slice(0, 10)), { message: 'validation.invalid' })
    .nullish(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

// Form schema for Asset (client-side). The messages are translation keys.
export const zAssetForm = z.object({
  name: zAsset.shape.name,
  category: z.string().optional(),
  purchase_price_pesos: typedNumber('assets.validation.price')
    .min(0.01, 'assets.validation.price')
    .refine((v) => Math.round(v * 100) <= Number.MAX_SAFE_INTEGER, {
      message: 'assets.validation.price_max',
    }),
  depreciation_months: typedNumber('assets.validation.months')
    .int('assets.validation.months')
    .min(1, 'assets.validation.months')
    .refine((value) => value % 12 === 0, { message: 'assets.validation.months_years' }),
  purchase_date: z.string().optional(),
});

// Validation schema for Patient
export const zPatient = z.object({
  id: z.string().uuid().optional(),
  clinic_id: z.string().uuid(),
  first_name: z.string().min(1, 'First name is required'),
  last_name: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().optional(),
  birth_date: z.string().optional(),
  first_visit_date: z.string().optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postal_code: z.string().optional(),
  notes: z.string().optional(),
  source_id: z.string().optional(),
  referred_by_patient_id: z.string().optional(),
  campaign_id: z.string().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

// Form schema for Patient (client-side). The messages are translation keys
export const zPatientForm = z.object({
  first_name: z.string().trim().min(1, 'patients.errors.first_name_required'),
  last_name: z.string().trim().min(1, 'patients.errors.last_name_required'),
  email: z.string().trim().email('patients.errors.email_invalid').optional().or(z.literal('')),
  phone: z.string().optional(),
  birth_date: z.string().optional()
    .refine((date) => !date || isBirthDate(date), 'patients.errors.birth_date_invalid'),
  first_visit_date: z.string().optional()
    .refine((date) => !date || isPastDay(date, getLocalDateISO()), 'patients.errors.first_visit_date_invalid'),
  gender: z.enum(['male', 'female', 'other', '']).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postal_code: z.string().optional(),
  notes: z.string().optional(),
  source_id: z.string().optional(),
  referred_by_patient_id: z.string().optional(),
  campaign_id: z.string().optional(),
  platform_id: z.string().optional(),
  acquisition_type: z.enum(['campaign', 'referral', 'organic', 'direct', '']).optional(),
});

export type ZPatient = z.infer<typeof zPatient>;
export type ZPatientForm = z.infer<typeof zPatientForm>;

// API error schema
export const zApiError = z.object({
  error: z.string(),
  message: z.string().optional(),
  details: z.any().optional(),
});
