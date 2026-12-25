/**
 * Summary of the clinic for "Export data for external AI". Uses the same calculations as Lara and
 * the screens. The export route checks who may ask for it.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizeAssetRecord } from '@/app/api/assets/asset-record'
import { createLeadConversion } from '@/lib/calc/lead-conversion'
import { firstTreatmentDateByPatient } from '@/lib/calc/patient-metrics'
import { decodeConvexValue, listConvexTable } from '@/lib/convex/server'
import { shouldReturnConvexData } from '@/lib/data-backend'
import { ClinicDataLoader } from './data-tools'
import { clinicToday, toDay } from './data-tools/values'
import { breakEven } from './snapshot/break-even'
import { capacityIn } from './snapshot/capacity'
import { EXPORT_SCHEMA } from './snapshot/export-schema'
import { inRange, lastDays, periodTotals, type DateRange } from './snapshot/period-totals'
import { cents, dayOf, round2, type Row } from './snapshot/rows'
import { assetDepreciation, clinicSchedule, monthlyFixedCosts, serviceCosts } from './snapshot/service-costs'
import { loadCostInputs, loadOutside, loadRecipes } from './snapshot/sources'

interface SnapshotOptions {
  /** Days back, today included */
  period?: number
  /** The summary is always fresh. Kept for the callers that still ask for it */
  forceRefresh?: boolean
}

const RECENT_LEADS = 50
const RECENT_CONVERSATIONS = 50
const RECENT_MESSAGES = 200

const count = (rows: Row[], key: (row: Row) => unknown): Record<string, number> =>
  rows.reduce<Record<string, number>>((totals, row) => {
    const name = String(key(row) || 'unknown')
    return { ...totals, [name]: (totals[name] ?? 0) + 1 }
  }, {})

const newest = (rows: Row[], field: string, limit: number) =>
  [...rows].sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? ''))).slice(0, limit)

const pick = (row: Row, fields: string[]): Row => Object.fromEntries(fields.map((field) => [field, row[field] ?? null]))

const createdIn = (range: DateRange) => (row: Row) => inRange(toDay(row.created_at) ?? '', range)

function leadsSummary(leads: Row[], range: DateRange, { isLead, isConverted }: ReturnType<typeof createLeadConversion>) {
  const recent = leads.filter(createdIn(range)).filter((lead) => isLead(lead, toDay(lead.created_at)!))
  const convertedNow = recent.filter(isConverted).length
  return {
    total: leads.length,
    converted_total: leads.filter(isConverted).length,
    new_in_period: recent.length,
    converted_in_period: convertedNow,
    conversion_rate_pct: recent.length > 0 ? round2((convertedNow / recent.length) * 100) : 0,
    by_status: count(recent, (lead) => lead.status),
    by_campaign: count(recent, (lead) => lead.campaign_name),
    recent: newest(leads, 'created_at', RECENT_LEADS).map((lead) =>
      pick(lead, [
        'id', 'full_name', 'email', 'phone', 'status', 'created_at', 'converted_at', 'converted_patient_id',
        'campaign_id', 'campaign_name',
      ])
    ),
  }
}

function conversationsSummary(conversations: Row[]) {
  return {
    total: conversations.length,
    open_count: conversations.filter((row) => row.status !== 'closed').length,
    in_progress_count: conversations.filter((row) => row.status === 'in_progress').length,
    by_status: count(conversations, (row) => row.status),
    recent: newest(conversations, 'last_message_at', RECENT_CONVERSATIONS).map((row) =>
      pick(row, [
        'id', 'channel', 'contact_name', 'contact_address', 'status', 'conversation_state', 'assigned_user_id',
        'last_message_at', 'last_message_preview', 'unread_count', 'campaign_id', 'lead_id', 'patient_id', 'created_at',
      ])
    ),
  }
}

/** Messages have no clinic column: they belong to the clinic through their conversation */
async function loadMessages(supabase: SupabaseClient, conversations: Row[], range: DateRange) {
  const ids = conversations.map((row) => String(row.id))
  let rows: Row[] = []
  if (shouldReturnConvexData('inbox_messages')) {
    const known = new Set(ids)
    rows = (decodeConvexValue(await listConvexTable('inbox_messages')) as Row[]).filter((row) =>
      known.has(String(row.conversation_id))
    )
  } else if (ids.length > 0) {
    const { data, error } = await supabase
      .from('inbox_messages')
      .select('id, conversation_id, role, direction, content, message_type, created_at')
      .in('conversation_id', ids)
      .order('created_at', { ascending: false })
      .limit(RECENT_MESSAGES)
    if (error) throw new Error(`Failed to read inbox_messages: ${error.message}`)
    rows = data ?? []
  }
  const inPeriod = rows.filter(createdIn(range))
  return {
    total_in_period: inPeriod.length,
    recent: newest(inPeriod, 'created_at', RECENT_MESSAGES).map((row) =>
      pick(row, ['id', 'conversation_id', 'role', 'direction', 'content', 'message_type', 'created_at'])
    ),
  }
}

export class ClinicSnapshotService {
  async getFullSnapshot(supabase: SupabaseClient, clinicId: string, { period = 30 }: SnapshotOptions = {}) {
    const loader = new ClinicDataLoader({ clinicId, supabase, can: async () => true })
    const today = clinicToday()
    const range = lastDays(today, period)

    const [clinic, costs, tables] = await Promise.all([
      loader.clinic(),
      loadCostInputs(loader),
      Promise.all(
        (['treatments', 'patients', 'services', 'supplies', 'expenses', 'leads', 'inbox_conversations'] as const).map(
          async (table) => (await loader.load(table)).rows
        )
      ),
    ])
    const [treatments, patients, services, supplies, expenses, leads, conversations] = tables
    const [recipes, messages, outside] = await Promise.all([
      loadRecipes(services),
      loadMessages(supabase, conversations, range),
      loadOutside(loader, treatments, expenses),
    ])

    const totals = periodTotals({ treatments, expenses, outside }, range, today)
    const even = breakEven({ treatments, ...costs }, today)
    const schedule = clinicSchedule(costs.timeSettings)
    const fixed = monthlyFixedCosts(costs)
    const priced = serviceCosts({ ...costs, services, recipes, supplies })
    const capacity = capacityIn(range, treatments, costs.timeSettings, today)
    const inPeriod = treatments.filter((row) => inRange(dayOf(row.treatment_date), range))
    const newPatients = patients.filter((row) => inRange(String(row.first_completed_date ?? ''), range))
    const best = (value: (service: (typeof totals.services)[number]) => number) =>
      [...totals.services].sort((a, b) => value(b) - value(a))[0]?.service_name ?? null
    const completed = totals.treatments.completed - totals.treatments.refunded
    const leadTotals = leadsSummary(leads, range, createLeadConversion(patients, firstTreatmentDateByPatient(treatments, today)))
    const { recent: _recentLeads, converted_total: _convertedTotal, ...leadAnalytics } = leadTotals

    return {
      app_schema: EXPORT_SCHEMA,
      clinic: {
        ...clinic,
        time_settings: schedule && {
          work_days: schedule.work_days,
          hours_per_day: schedule.hours_per_day,
          real_productivity_pct: schedule.productivity_pct,
          available_treatment_minutes: Math.round(schedule.effective_minutes),
        },
      },
      period: { ...range, days: period },
      data: {
        patients: {
          total: patients.length,
          new_in_period: totals.patients.new,
          active_in_period: totals.patients.attended,
          by_source: count(newPatients, (row) => row.acquisition_type),
        },
        treatments: {
          total: treatments.length,
          total_in_period: totals.treatments.total,
          completed_in_period: totals.treatments.completed,
          cancelled_in_period: totals.treatments.cancelled,
          refunded_in_period: totals.treatments.refunded,
          total_revenue_cents: totals.income_cents,
          billed_cents: totals.billed_cents,
          avg_price_cents: completed > 0 ? Math.round(totals.billed_cents / completed) : 0,
          by_service: totals.services,
        },
        services: {
          total: services.length,
          with_pricing: priced.filter((service) => service.has_price).length,
          with_supplies: priced.filter((service) => service.supplies_count > 0).length,
          list: priced,
        },
        supplies: {
          total_items: supplies.length,
          linked_to_services: new Set(recipes.map((row) => String(row.supply_id))).size,
        },
        assets: {
          total_count: costs.assets.length,
          total_purchase_value_cents: costs.assets.reduce((total, row) => total + normalizeAssetRecord(row).purchase_price_cents, 0),
          monthly_depreciation_cents: fixed.depreciation_cents,
          items: costs.assets.map((row) => ({ name: row.name, monthly_depreciation_cents: assetDepreciation(row) })),
        },
        expenses: {
          total_in_period_cents: totals.expenses_cents ?? 0,
          count: totals.expenses_count ?? 0,
          by_category: Object.fromEntries(
            (totals.expenses_by_category ?? []).map((item) => [item.category || 'unknown', item.amount_cents])
          ),
        },
        fixed_costs: {
          monthly_total_cents: fixed.manual_cents,
          with_depreciation_cents: fixed.total_cents,
          items: costs.fixedCosts.map((row) => ({ name: row.concept ?? row.name, amount_cents: cents(row.amount_cents) })),
        },
        leads: leadTotals,
        inbox_conversations: conversationsSummary(conversations),
        inbox_messages: messages,
        full_patients: newest(patients, 'created_at', patients.length).map((row) =>
          pick(row, ['id', 'first_name', 'last_name', 'phone', 'email', 'notes', 'created_at', 'first_completed_date'])
        ),
        full_treatments: newest(inPeriod, 'treatment_date', inPeriod.length).map((row) => ({
          id: row.id,
          date: dayOf(row.treatment_date),
          time: row.treatment_time ?? null,
          patient: row.patient_name ?? null,
          service: row.service_name ?? null,
          price_cents: cents(row.price_cents),
          paid_cents: cents(row.income_cents),
          duration_minutes: row.minutes ?? row.duration_minutes ?? null,
          status: row.status ?? null,
          is_refunded: Boolean(row.is_refunded),
          tooth_number: row.tooth_number ?? null,
          notes: row.notes ?? null,
        })),
      },
      analytics: {
        break_even: even,
        margins: {
          avg_variable_cost_pct: even.variable_cost_pct,
          contribution_margin_pct: even.contribution_margin_pct,
          net_margin_pct: totals.profit_margin_pct ?? null,
        },
        profitability: { net_profit_cents: totals.profit_cents ?? 0, profit_margin_pct: totals.profit_margin_pct ?? null },
        efficiency: {
          treatments_per_day: round2(totals.treatments.completed / period),
          revenue_per_hour_cents:
            capacity && capacity.used_minutes > 0 ? Math.round(totals.income_cents / (capacity.used_minutes / 60)) : null,
          capacity_utilization_pct: capacity?.used_pct ?? null,
          total_available_minutes: capacity?.available_minutes ?? null,
          total_used_minutes: capacity?.used_minutes ?? null,
        },
        top_performers: {
          most_profitable_service: best((service) => service.profit_cents),
          most_revenue_service: best((service) => service.billed_cents),
          most_frequent_service: best((service) => service.count),
        },
        leads: leadAnalytics,
      },
    }
  }
}
