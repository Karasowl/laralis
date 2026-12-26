import { z } from 'zod'
import type { CampaignShare } from '@/lib/calc/campaign-shares'
import { isRealDay } from '@/lib/zod'

// Expense categorization for financial analysis
export const VARIABLE_EXPENSE_CATEGORIES = {
  MATERIALS: 'materials',
  LAB_FEES: 'lab_fees',
  SUPPLIES_DENTAL: 'supplies_dental'
} as const

export const FIXED_EXPENSE_CATEGORIES = {
  RENT: 'rent',
  SALARIES: 'salaries',
  UTILITIES: 'utilities',
  INSURANCE: 'insurance',
  SOFTWARE: 'software_subscriptions',
  MARKETING: 'marketing',
  MAINTENANCE: 'maintenance',
  OTHER: 'other'
} as const

export const ALL_EXPENSE_CATEGORIES = {
  ...VARIABLE_EXPENSE_CATEGORIES,
  ...FIXED_EXPENSE_CATEGORIES
} as const

/** What changes with the treatments. Everything else is paid every month, with patients or without them */
export const isVariablePurchase = (expense: { expense_category?: string; related_supply_id?: string }) =>
  Boolean(expense.related_supply_id) ||
  Object.values(VARIABLE_EXPENSE_CATEGORIES).some((category) => category === expense.expense_category)

export type ExpenseCategoryType = typeof ALL_EXPENSE_CATEGORIES[keyof typeof ALL_EXPENSE_CATEGORIES]

// Recurrence interval types
export type RecurrenceInterval = 'weekly' | 'monthly' | 'yearly'

// Database types
export interface Expense {
  id: string
  clinic_id: string
  expense_date: string
  category_id?: string
  category: string
  subcategory?: string
  description?: string
  amount_cents: number
  vendor?: string
  invoice_number?: string
  // Optional free-text notes for the expense
  notes?: string
  is_recurring: boolean
  is_variable?: boolean  // True if variable cost (materials, lab fees), false if fixed
  expense_category?: string  // Category: materials, lab_fees, rent, salaries, etc.
  campaign_id?: string
  campaign_shares?: CampaignShare[] | null  // Its parts, when it is not whole of one campaign
  related_asset_id?: string
  bought_asset?: boolean  // The asset that it bought was deleted from the assets later
  related_supply_id?: string
  quantity?: number
  portions_per_presentation?: number | null  // Portions of each box when it was bought, 0 if it added none to the stock
  auto_processed: boolean
  arrival_pending?: boolean  // A repeated purchase whose boxes nobody has said yet that arrived
  // Recurring expense configuration
  recurrence_interval?: RecurrenceInterval | null  // weekly, monthly, yearly (null from DB)
  recurrence_day?: number | null  // Day of month (1-31) or week (1-7 for weekly)
  next_recurrence_date?: string | null  // Next scheduled generation date
  parent_expense_id?: string  // Reference to template expense (null if template)
  parent_deleted?: boolean  // Worked out by the list: nobody creates more expenses like this one
  // Budget tracking
  related_fixed_cost_id?: string  // Reference to planned fixed cost for budget vs actual analysis
  // Payment to the lab or the specialist of one treatment
  related_treatment_id?: string
  outside_supply_id?: string  // Line of the recipe that it pays
  outside_before_cents?: number  // What other expenses without a link had already paid of it
  created_at: string
  updated_at: string
}

// Expense categories and subcategories
export const EXPENSE_CATEGORIES = {
  EQUIPOS: 'Equipos',
  INSUMOS: 'Insumos', 
  SERVICIOS: 'Servicios',
  MANTENIMIENTO: 'Mantenimiento',
  MARKETING: 'Marketing',
  ADMINISTRATIVOS: 'Administrativos',
  PERSONAL: 'Personal',
  OTROS: 'Otros'
} as const

export const EXPENSE_SUBCATEGORIES = {
  // Equipos
  DENTAL: 'Dental',
  MOBILIARIO: 'Mobiliario',
  TECNOLOGIA: 'Tecnología',
  HERRAMIENTAS: 'Herramientas',
  
  // Insumos
  ANESTESIA: 'Anestesia',
  MATERIALES: 'Materiales',
  LIMPIEZA: 'Limpieza',
  PROTECCION: 'Protección',
  
  // Servicios
  ELECTRICIDAD: 'Electricidad',
  AGUA: 'Agua',
  INTERNET: 'Internet',
  TELEFONO: 'Teléfono',
  GAS: 'Gas',
  
  // Mantenimiento
  EQUIPOS_MANT: 'Equipos',
  INSTALACIONES: 'Instalaciones',
  SOFTWARE: 'Software',
  
  // Marketing
  PUBLICIDAD: 'Publicidad',
  PROMOCIONES: 'Promociones',
  EVENTOS: 'Eventos',
  
  // Administrativos
  PAPELERIA: 'Papelería',
  CONTABILIDAD: 'Contabilidad',
  LEGAL: 'Legal',
  
  // Personal
  NOMINA: 'Nómina',
  BENEFICIOS: 'Beneficios',
  CAPACITACION: 'Capacitación'
} as const

export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES
export type ExpenseSubcategory = keyof typeof EXPENSE_SUBCATEGORIES

// The messages of these schemas are translation keys, shown with useFieldError

// The list, the charts and the daily job compare dates as text, so the year needs four digits
const expenseDate = z
  .string({ required_error: 'expenses.validation.dateRequired' })
  .min(1, 'expenses.validation.dateRequired')
  .refine((value) => !value || (value.startsWith('20') && isRealDay(value.slice(0, 10))), 'expenses.validation.dateInvalid')
  .transform((value) => value.slice(0, 10))

const categoryName = z
  .string({ required_error: 'expenses.validation.categoryRequired' })
  .min(1, 'expenses.validation.categoryRequired')

const shortText = z.string().max(500, 'expenses.validation.textTooLong')
const longText = z.string().max(5000, 'expenses.validation.notesTooLong')
const assetName = z.string().max(200, 'assets.validation.name_long')
// The stock keeps exact numbers up to this many boxes, however many portions each one has
const MAX_BOXES = 1_000_000

/** Whole number of a form field, that keeps the text as it was typed. Empty means no value. */
const typedWholeNumber = (
  max = Number.MAX_SAFE_INTEGER, message = 'expenses.validation.wholeNumber', tooLarge = message
) =>
  z.preprocess(
    (value) => (value === '' || value === null ? undefined : value),
    z.coerce.number({ invalid_type_error: message }).int(message).min(1, message).max(max, tooLarge).optional()
  )

interface LinkedPurchase {
  related_supply_id?: string | null
  quantity?: number | null
  create_asset?: boolean
  asset_name?: string | null
  asset_useful_life_years?: number | null
}

/** Without these the expense was saved and the stock or the asset were silently left out */
function requireLinkedPurchase(values: LinkedPurchase, ctx: z.RefinementCtx) {
  const missing = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (values.related_supply_id && !values.quantity) missing('quantity', 'expenses.validation.quantityRequired')
  if (values.create_asset && !values.asset_name?.trim()) missing('asset_name', 'expenses.validation.assetNameRequired')
  if (values.create_asset && !values.asset_useful_life_years) {
    missing('asset_useful_life_years', 'expenses.validation.assetLifeRequired')
  }
}

// Form validation schema (for client-side forms with pesos)
export const expenseFormSchema = z.object({
  expense_date: expenseDate,
  category_id: z.string().uuid().optional(),
  category: categoryName,
  subcategory: z.string().optional(),
  description: shortText.optional(),
  notes: longText.optional(),
  // UX: el formulario trabaja en pesos (número con decimales)
  // La conversión a centavos se hace manualmente en los endpoints API
  amount_pesos: z.coerce
    .number({ invalid_type_error: 'expenses.validation.amountInvalid' })
    .positive('expenses.validation.amountPositive')
    .refine((v) => Math.round(v * 100) <= Number.MAX_SAFE_INTEGER, 'expenses.validation.amountTooLarge'),
  vendor: shortText.optional(),
  invoice_number: shortText.optional(),
  is_recurring: z.boolean().default(false),
  is_variable: z.boolean().default(false),  // For financial analysis categorization
  expense_category: z.string().optional(),  // materials, lab_fees, rent, salaries, etc.
  campaign_id: z.string().uuid().optional(),
  campaign_shares: z.null().optional(),  // Null once the person chooses another thing than the parts it has
  quantity: typedWholeNumber(MAX_BOXES, undefined, 'expenses.validation.quantityTooLarge'),
  related_supply_id: z.string().optional(),
  create_asset: z.boolean().default(false),
  asset_name: assetName.optional(),
  asset_useful_life_years: typedWholeNumber(),
  // Recurring expense configuration
  recurrence_interval: z.enum(['weekly', 'monthly', 'yearly']).optional(),
  recurrence_day: typedWholeNumber(31, 'expenses.validation.recurrenceDayInvalid'),
  // Budget tracking
  related_fixed_cost_id: z.string().uuid().optional()
}).superRefine(requireLinkedPurchase)

export type ExpenseFormData = z.infer<typeof expenseFormSchema>

// Database validation schema (for API with amount_cents)
// Optional fields accept null, which is how the screen clears a value on edit
export const expenseDbSchema = z.object({
  expense_date: expenseDate,
  category_id: z.string().uuid().nullish(),
  category: categoryName,
  subcategory: shortText.nullish(),
  description: shortText.nullish(),
  notes: longText.nullish(),
  amount_cents: z
    .number({ required_error: 'expenses.validation.amountPositive', invalid_type_error: 'expenses.validation.amountInvalid' })
    .int()
    .positive('expenses.validation.amountPositive')
    .max(Number.MAX_SAFE_INTEGER, 'expenses.validation.amountTooLarge'),
  vendor: shortText.nullish(),
  invoice_number: shortText.nullish(),
  is_recurring: z.boolean().default(false),
  is_variable: z.boolean().default(false),  // For financial analysis categorization
  expense_category: z.string().nullish(),  // materials, lab_fees, rent, salaries, etc.
  campaign_id: z.string().uuid().nullish(),
  campaign_shares: z.null().optional(),  // Here they are only taken away. The route of the campaigns shares it
  quantity: z.number().int().positive().max(MAX_BOXES, 'expenses.validation.quantityTooLarge').nullish(),
  related_supply_id: z.string().nullish(),
  create_asset: z.boolean().default(false),
  asset_name: assetName.nullish(),
  asset_useful_life_years: z.number().int().positive().nullish(),
  // Recurring expense configuration
  recurrence_interval: z.enum(['weekly', 'monthly', 'yearly']).nullish(),
  recurrence_day: z.number().int().min(1).max(31).nullish(),
  next_recurrence_date: z.string().nullish(),
  parent_expense_id: z.string().uuid().nullish(),
  // Budget tracking
  related_fixed_cost_id: z.string().uuid().nullish()
})

/** A new expense asks other programs for the same as the form. An edit brings only what changed */
export const newExpenseSchema = expenseDbSchema.superRefine(requireLinkedPurchase).refine(
  (expense) => !expense.is_recurring || expense.recurrence_interval,
  { path: ['recurrence_interval'], message: 'expenses.validation.recurrenceRequired' }
)

// API request/response types
export interface CreateExpenseRequest extends Omit<ExpenseFormData, 'create_asset' | 'asset_name' | 'asset_useful_life_years'> {
  clinic_id: string
}

export interface UpdateExpenseRequest extends Partial<CreateExpenseRequest> {
  id: string
}

export interface ExpenseWithRelations extends Expense {
  supply?: {
    id: string
    name: string
    category: string
  }
  asset?: {
    id: string
    name: string
    category: string
  }
  campaign?: {
    id: string
    name: string
    platform_name?: string
  }
}

// Filter and query types
export interface ExpenseFilters {
  category?: string
  subcategory?: string
  vendor?: string
  start_date?: string
  end_date?: string
  min_amount?: number
  max_amount?: number
  is_recurring?: boolean
  auto_processed?: boolean
}

export interface ExpenseStats {
  total_amount: number
  total_count: number
  by_category: Array<{
    category: string
    amount: number
    count: number
    percentage: number
  }>
  by_month: Array<{
    month: string
    amount: number
    count: number
  }>
  vs_fixed_costs: {
    /** False when the clinic has no fixed costs. The plan can also be 0 in dates that it does not cover */
    configured: boolean
    planned: number
    actual: number
    variance: number
    variance_percentage: number | null
  }
}

// Low stock alert type
export interface LowStockAlert {
  id: string
  name: string
  category: string
  stock_quantity: number
  min_stock_alert: number
  /** Nobody chose the minimum, it is the one that every supply starts with */
  is_default_minimum?: boolean
  clinic_id: string
  clinic_name: string
}
