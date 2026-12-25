/**
 * The actions, as the model sees them. Calling one changes nothing: the app shows a card and the
 * person decides. The parameters are checked again in actions/schemas.ts.
 */
import type { ClinicDataLoader } from './data-tools'
import type { ActionType, AIFunction } from './types'
import { ACTION_PERMISSIONS } from './actions/schemas'

const serviceId = { type: 'string', description: 'Id of the service, from SERVICES' }
const changeType = { type: 'string', enum: ['percentage', 'fixed'] }
const changeValue = {
  type: 'number',
  description: 'Percent when percentage (10 = +10%, -5 = -5%). Cents when fixed (5000 = $50 more)',
}
const date = (description: string) => ({ type: 'string', description: `${description}, as YYYY-MM-DD` })

const define = (
  name: ActionType,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = []
): AIFunction => ({ name, description, parameters: { type: 'object', properties, required } })

const ACTION_FUNCTIONS: AIFunction[] = [
  define(
    'update_service_price',
    'Change what the patient pays for one service. If the service has a promotion, it ends and this becomes its price.',
    {
      service_id: serviceId,
      new_price_cents: { type: 'integer', description: 'Price in cents: 70000 is $700' },
      reason: { type: 'string', description: 'Why, when the person says it' },
    },
    ['service_id', 'new_price_cents']
  ),
  define(
    'adjust_service_margin',
    'Set the price of one service so that it leaves a percentage over its cost. For "60% de margen" over the price, convert it first and say so.',
    {
      service_id: serviceId,
      target_margin_pct: { type: 'number', description: 'Profit over the COST, in percent: 50 means price = cost x 1.5' },
    },
    ['service_id', 'target_margin_pct']
  ),
  define(
    'bulk_update_prices',
    'Raise or lower several prices at once by the same percentage or amount. Promotions stay on.',
    {
      change_type: changeType,
      change_value: changeValue,
      service_ids: { type: 'array', items: { type: 'string' }, description: 'Only these services. Leave out for all' },
      category: { type: 'string', description: 'Only the services of this category' },
    },
    ['change_type', 'change_value']
  ),
  define(
    'create_expense',
    'Record an expense that already happened. Example: "Gasté $500 en guantes".',
    {
      amount_cents: { type: 'integer', description: 'Amount in cents: 50000 is $500' },
      category_id: { type: 'string', description: 'Id of the closest one in EXPENSE CATEGORIES' },
      description: { type: 'string', description: "In the person's words" },
      expense_date: date('The day it was paid. Today when they do not say'),
    },
    ['amount_cents', 'category_id', 'description', 'expense_date']
  ),
  define('update_time_settings', 'Change the work schedule of the clinic. Send only what changes.', {
    work_days: { type: 'integer', description: 'Work days a MONTH (1 to 31)' },
    hours_per_day: { type: 'number', description: 'Hours a day (1 to 24)' },
    real_productivity_pct: { type: 'number', description: 'Percent of the time spent with patients (1 to 100)' },
  }),
  define(
    'simulate_price_change',
    'What would happen if one or all prices changed, with the treatments of the last 30 days. Saves nothing.',
    { service_id: { ...serviceId, description: 'Leave out for all the services' }, change_type: changeType, change_value: changeValue },
    ['change_type', 'change_value']
  ),
  define('forecast_revenue', 'Income to expect in the next days at the pace of the last 90. Saves nothing.', {
    days: { type: 'integer', description: 'Days ahead. 30 by default' },
  }),
  define('identify_underperforming_services', 'Services that leave less than a percentage over their cost. Saves nothing.', {
    min_margin_pct: { type: 'number', description: 'Percentage over the cost. 30 by default' },
  }),
  define('analyze_patient_retention', 'How many patients came and how many came back. Saves nothing.', {
    period_days: { type: 'integer', description: 'Days back. 90 by default' },
  }),
  define('optimize_inventory', 'Supplies to buy, from the stock and what the treatments used. Saves nothing.', {
    days_ahead: { type: 'integer', description: 'Days the stock should last. 30 by default' },
  }),
  define(
    'compare_periods',
    'Income, expenses, profit, treatments and patients of two periods side by side. One that is not over is compared with the same days of the other. Saves nothing.',
    {
      period1_start: date('First day of the older period'),
      period1_end: date('Last day of the older period'),
      period2_start: date('First day of the newer period'),
      period2_end: date('Last day of the newer period'),
      metrics: {
        type: 'array',
        items: { type: 'string', enum: ['revenue', 'expenses', 'treatments', 'patients'] },
        description: 'Leave out to compare everything',
      },
    },
    ['period1_start', 'period1_end', 'period2_start', 'period2_end']
  ),
]

/** Only what this person may do. What is not offered cannot be proposed */
export async function allowedActions(loader: ClinicDataLoader): Promise<AIFunction[]> {
  const allowed = await Promise.all(
    ACTION_FUNCTIONS.map(async ({ name }) => {
      const checks = await Promise.all(ACTION_PERMISSIONS[name as ActionType].map((permission) => loader.can(permission)))
      return checks.every(Boolean)
    })
  )
  return ACTION_FUNCTIONS.filter((_, index) => allowed[index])
}
