/** Prepares the card of an action, and carries out the one the person confirmed. */
import type { ClinicDataLoader } from '../data-tools'
import { loadCategories, loadCostInputs, loadOutside, loadPriceRows } from '../snapshot/sources'
import type { ActionParams, ActionType } from '../types'
import * as analysis from './analysis'
import type { ActionChange, ActionPreview } from './changes'
import { ActionError, planBulkPrices, planExpense, planMargin, planPrice, planTime, sameChanges, type ActionPlan } from './plan'
import * as reports from './reports'
import { ACTION_SCHEMAS } from './schemas'
import { findDoneAction, logAction, saveWrites } from './store'
import { changeLine, plain, type ActionText } from './text'

export interface ActionContext {
  clinicId: string
  userId: string
  loader: ClinicDataLoader
  /** Calendar day in the clinic, YYYY-MM-DD */
  today: string
  text: ActionText
}

export interface ActionOutcome {
  /** What the chat shows, in the person's language */
  message: string
  [detail: string]: unknown
}

type Planner<A extends ActionType> = (params: ActionParams[A], context: ActionContext) => Promise<ActionPlan>
type Analyst<A extends ActionType> = (params: ActionParams[A], context: ActionContext) => Promise<ActionOutcome>

const PLANNERS: { [A in ActionType]?: Planner<A> } = {
  update_service_price: async (params, { loader }) => planPrice(params, await loadPriceRows(loader)),
  adjust_service_margin: async (params, { loader }) => planMargin(params, await loadPriceRows(loader)),
  bulk_update_prices: async (params, { loader }) => planBulkPrices(params, await loadPriceRows(loader)),
  create_expense: async (params, { clinicId }) => planExpense(params, { categories: await loadCategories(clinicId) }),
  update_time_settings: async (params, { loader }) => planTime(params, await loadCostInputs(loader)),
}

const outcome = <T extends object>(data: T, report: (data: T, text: ActionText) => string, text: ActionText) => ({
  ...data,
  message: report(data, text),
})

const ANALYSTS: { [A in ActionType]?: Analyst<A> } = {
  simulate_price_change: async (params, { loader, today, text }) => {
    const [rows, treatments] = await Promise.all([loadPriceRows(loader), loader.rows('treatments')])
    if (params.service_id && !rows.services.some((row) => String(row.id) === params.service_id)) {
      throw new ActionError('SERVICE_NOT_FOUND', `This clinic has no service with id ${params.service_id}.`)
    }
    return outcome(analysis.simulatePrices(params, { ...rows, treatments }, today), reports.simulationReport, text)
  },
  forecast_revenue: async (params, { loader, today, text }) =>
    outcome(analysis.forecastIncome(params, await loader.rows('treatments'), today), reports.forecastReport, text),
  identify_underperforming_services: async (params, { loader, text }) =>
    outcome(analysis.lowMarkupServices(params, await loadPriceRows(loader)), reports.lowMarkupReport, text),
  analyze_patient_retention: async (params, { loader, today, text }) => {
    const [patients, treatments] = await Promise.all([loader.rows('patients'), loader.rows('treatments')])
    return outcome(analysis.patientRetention(params, { patients, treatments }, today), reports.retentionReport, text)
  },
  optimize_inventory: async (params, { loader, today, text }) => {
    const [rows, treatments] = await Promise.all([loadPriceRows(loader), loader.rows('treatments')])
    return outcome(analysis.suppliesToBuy(params, { ...rows, treatments }, today), reports.suppliesReport, text)
  },
  compare_periods: async (params, { loader, today, text }) => {
    const [treatments, expenses] = await Promise.all([loader.rows('treatments'), loader.rows('expenses')])
    const outside = await loadOutside(loader, treatments, expenses)
    return outcome(analysis.comparePeriods(params, { treatments, expenses, outside }, today), reports.comparisonReport, text)
  },
}

function parseParams<A extends ActionType>(action: A, params: unknown): ActionParams[A] {
  // Models send null for the parameters they leave out
  const given = Object.entries((params ?? {}) as Record<string, unknown>).filter(([, value]) => value !== null)
  const parsed = ACTION_SCHEMAS[action].safeParse(Object.fromEntries(given))
  if (!parsed.success) {
    const issues = parsed.error.errors.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    throw new ActionError('INVALID_PARAMETERS', issues.join('. '))
  }
  return parsed.data as ActionParams[A]
}

const plannerOf = <A extends ActionType>(action: A) => PLANNERS[action] as Planner<A> | undefined

/** What the card shows before anyone confirms. Throws an ActionError when it cannot be done */
export async function prepareAction<A extends ActionType>(
  action: A,
  rawParams: unknown,
  context: ActionContext
): Promise<{ params: ActionParams[A]; preview: ActionPreview; before?: unknown; after?: unknown }> {
  const params = parseParams(action, rawParams)
  const plan = await plannerOf(action)?.(params, context)
  return { params, preview: plan?.preview ?? { changes: [] }, before: plan?.before, after: plan?.after }
}

function doneMessage(action: ActionType, preview: ActionPreview, text: ActionText): string {
  const name = text.t(`actions.names.${action}`)
  const title = preview.subject
    ? text.t('results.doneFor', { action: name, subject: plain(preview.subject) })
    : text.t('results.done', { action: name })
  return [`**${title}**`, '', ...preview.changes.map((change) => changeLine(change, text))].join('\n')
}

export interface Confirmation {
  /** Id of the card. The same card never applies twice */
  suggestionId: string
  /** What the card showed. When the data moved since then, nothing is saved */
  shown?: ActionChange[]
}

export async function runAction<A extends ActionType>(
  action: A,
  rawParams: unknown,
  context: ActionContext,
  { suggestionId, shown }: Confirmation
): Promise<{ params: ActionParams[A]; result: ActionOutcome }> {
  const params = parseParams(action, rawParams)
  const analyse = ANALYSTS[action] as Analyst<A> | undefined
  if (analyse) return { params, result: await analyse(params, context) }

  const { clinicId, userId, text } = context
  const done = await findDoneAction(clinicId, suggestionId)
  if (done?.action_type === action) return { params, result: done.result }

  const { preview, writes, before, after } = await plannerOf(action)!(params, context)
  if (shown && !sameChanges(shown, preview.changes)) {
    throw new ActionError('DATA_CHANGED', 'The data changed since the card was shown.')
  }
  await saveWrites(writes, clinicId, suggestionId)
  const result = { message: doneMessage(action, preview, text), preview, before, after }
  await logAction(clinicId, suggestionId, { action_type: action, user_id: userId, params, result })
  return { params, result }
}
