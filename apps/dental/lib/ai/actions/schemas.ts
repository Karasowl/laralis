/** Parameters and permissions of every action. The model's calls and the API go through the same rules. */
import { z } from 'zod'
import type { Permission } from '@/lib/permissions'
import { isCalendarDay } from '../snapshot/rows'
import type { ActionType } from '../types'

const id = z.string().uuid()
/** A number, or a number written as text. true, null and "" are not numbers here */
const number = z.union([z.number(), z.string().trim().regex(/^-?\d+(\.\d+)?$/, 'Use a number').transform(Number)])
const between = (min: number, max: number) =>
  number.refine((value) => value >= min && value <= max, `Use a number from ${min} to ${max}`)
const days = between(1, 730).refine(Number.isInteger, 'Use whole days')
const day = z
  .string()
  .transform((value) => value.slice(0, 10))
  .refine(isCalendarDay, 'Use a real date as YYYY-MM-DD')

export const ACTION_SCHEMAS = {
  update_service_price: z.object({
    service_id: id,
    new_price_cents: number,
    reason: z.string().max(500).optional(),
  }),
  adjust_service_margin: z.object({ service_id: id, target_margin_pct: number }),
  bulk_update_prices: z.object({
    change_type: z.enum(['percentage', 'fixed']),
    change_value: number,
    service_ids: z.array(id).optional(),
    category: z.string().trim().min(1).optional(),
  }),
  create_expense: z.object({
    amount_cents: number,
    category_id: id,
    description: z.string().trim().min(1).max(500),
    expense_date: z.string().min(1),
  }),
  update_time_settings: z.object({
    work_days: number.optional(),
    hours_per_day: number.optional(),
    real_productivity_pct: number.optional(),
  }),
  simulate_price_change: z.object({
    service_id: id.optional(),
    change_type: z.enum(['percentage', 'fixed']),
    change_value: number,
  }),
  forecast_revenue: z.object({ days: days.optional() }),
  identify_underperforming_services: z.object({ min_margin_pct: between(0, 999.99).optional() }),
  analyze_patient_retention: z.object({ period_days: days.optional() }),
  optimize_inventory: z.object({ days_ahead: days.optional() }),
  compare_periods: z
    .object({
      period1_start: day,
      period1_end: day,
      period2_start: day,
      period2_end: day,
      metrics: z.array(z.enum(['revenue', 'expenses', 'treatments', 'patients'])).optional(),
    })
    .refine((value) => value.period1_start <= value.period1_end && value.period2_start <= value.period2_end, {
      message: 'Each period must start before it ends',
    }),
} satisfies Record<ActionType, z.ZodTypeAny>

const CHANGE_PRICES: Permission[] = ['lara.execute_actions', 'services.set_prices']
const SEE_FINANCES: Permission[] = ['lara.use_query_mode', 'financial_reports.view']

export const ACTION_PERMISSIONS: Record<ActionType, Permission[]> = {
  update_service_price: CHANGE_PRICES,
  adjust_service_margin: CHANGE_PRICES,
  bulk_update_prices: CHANGE_PRICES,
  create_expense: ['lara.execute_actions', 'expenses.create'],
  update_time_settings: ['lara.execute_actions', 'settings.edit'],
  simulate_price_change: SEE_FINANCES,
  forecast_revenue: SEE_FINANCES,
  identify_underperforming_services: SEE_FINANCES,
  compare_periods: SEE_FINANCES,
  analyze_patient_retention: ['lara.use_query_mode', 'patients.view'],
  optimize_inventory: ['lara.use_query_mode', 'supplies.view'],
}
